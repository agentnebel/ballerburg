// With the repo served over HTTP: CHROME=chromium node tests/playability.mjs http://127.0.0.1:8766/
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const url = process.argv[2] ?? 'http://127.0.0.1:8766/';
const profile = await mkdtemp(join(tmpdir(), 'ballerburg-'));
const chrome = spawn(process.env.CHROME || 'chromium', [
  '--headless', '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
], { env: { HOME: profile, TMPDIR: profile, PATH: process.env.PATH }, stdio: ['ignore', 'ignore', 'pipe'] });
let socket, browserFailure, startupLog = '';
chrome.stderr.on('data', data => { startupLog = (startupLog + data).slice(-2000); });
chrome.on('error', error => { browserFailure = error; });
chrome.on('exit', (code, signal) => { browserFailure = Error(`Chromium exited (${signal ?? code}): ${startupLog}`); });

async function until(fn, message, timeout = 12000) {
  const end = Date.now() + timeout;
  do {
    if (browserFailure) throw browserFailure;
    if (await fn()) return;
    await sleep(60);
  } while (Date.now() < end);
  assert.fail(message);
}

try {
  let port;
  await until(async () => {
    try { [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n'); } catch {}
    return port;
  }, 'Chromium did not open its debugging port');
  const [page] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  const pending = new Map(), exceptions = [];
  let id = 0;
  socket.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    if (event.method === 'Runtime.exceptionThrown') {
      const details = event.params.exceptionDetails;
      exceptions.push(details.exception?.description ?? details.text);
    }
    const command = pending.get(event.id);
    if (!command) return;
    pending.delete(event.id);
    event.error ? command.reject(Error(event.error.message)) : command.resolve(event.result);
  };
  const cmd = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  async function js(expression) {
    const { result, exceptionDetails } = await cmd('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  async function open(width, height, mobile = false) {
    await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await cmd('Page.navigate', { url: new URL(url).href });
    await until(() => js(`document.readyState === 'complete' && window.__baller?.state === 'menu' && !!document.querySelector('#startBtn')`), 'Game menu did not load');
  }
  async function tap(selector, mobile = false) {
    const point = await js(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
      if (!box || !box.width || !box.height) return null;
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      return document.elementFromPoint(x, y)?.matches(${JSON.stringify(selector)}) ? {x, y} : null;
    })()`);
    assert(point, `${selector} is missing, hidden or covered`);
    if (mobile) {
      await Promise.all([
        cmd('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }),
        cmd('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
      ]);
    } else {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await cmd('Input.dispatchMouseEvent', { ...point, type, button: 'left', clickCount: 1 });
      }
    }
  }
  async function key(code, key, windowsVirtualKeyCode) {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await cmd('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode });
    }
  }
  async function check(name, run) {
    exceptions.length = 0;
    try { await run(); assert.deepEqual(exceptions, []); console.log(`PASS ${name}`); }
    catch (error) { console.error(`FAIL ${name}: ${error.message}`, ...exceptions); process.exitCode = 1; }
  }
  const shot = `__baller.players[__baller.cur].cannons[__baller.players[__baller.cur].sel]`;
  async function screenshot(name) {
    if (!process.env.SCREENSHOT_DIR) return;
    const { data } = await cmd('Page.captureScreenshot');
    await writeFile(join(process.env.SCREENSHOT_DIR, `${name}.png`), Buffer.from(data, 'base64'));
  }
  await cmd('Runtime.enable');
  await cmd('Page.enable');
  // Pin starting player and terrain, not projectile physics or turn handling.
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: "Math.random = () => 0.4; addEventListener('error', () => { window.testError = true; });",
  });

  await check('Desktop: start, aim, cross midfield and pass the turn', async () => {
    await open(1200, 760);
    await tap('#startBtn');
    const angle = await js(`${shot}.angle`);
    await key('KeyW', 'w', 87);
    assert.equal(await js(`${shot}.angle`), angle + 1);
    await js('__baller.wind = 0; window.crossed = false; (function watch() { crossed ||= __baller.proj?.x > 40; requestAnimationFrame(watch); })()');
    await screenshot('desktop');
    await key('Space', ' ', 32);
    await until(() => js(`__baller.state === 'over' || window.testError || (__baller.state === 'aim' && __baller.cur === 1)`), 'Red shot did not resolve');
    assert.equal(await js('__baller.state'), 'aim', await js(`document.querySelector('#overlay').textContent`));
    assert.equal(await js('__baller.cur'), 1);
    assert.equal(await js('crossed'), true, 'A normal shot fell short of midfield');
    const power = await js(`${shot}.power`);
    await key('ArrowRight', 'ArrowRight', 39);
    assert.equal(await js(`${shot}.power`), power + 1);
  });

  await check('Wool impact: destroy the block, register a winner and restart', async () => {
    await open(1200, 760);
    await tap('#startBtn');
    await js(`(() => {
      const b = __baller, k = b.players[1].king;
      window.hitBlock = [k.x, k.y];
      b.world[k.y * 80 + k.x] = 9;
      b.fire();
      Object.assign(b.proj, { x: k.x + .5, y: k.y + .5, vx: 0, vy: 0 });
    })()`);
    await until(() => js(`__baller.state === 'over' || window.testError`), 'Impact stopped the game before a winner was shown');
    assert.equal(await js('__baller.players[1].king.alive'), false);
    assert.equal(await js('window.hitBlock && __baller.get(...hitBlock)'), 0);
    assert.match(await js(`document.querySelector('#overlay').textContent`), /Rot gewinnt/);
    await tap('#startBtn');
    assert.equal(await js('__baller.state'), 'aim');
    assert.equal(await js('__baller.players[1].king.alive'), true);
  });

  for (const [width, height] of [[390, 844], [320, 568]]) {
    await check(`Touch ${width}×${height}: start, aim, switch cannon and fire`, async () => {
      await open(width, height, true);
      assert.equal(await js('document.documentElement.clientWidth'), width, 'Page uses a fixed desktop viewport');
      assert.equal(await js('document.documentElement.scrollWidth'), width, 'Page overflows horizontally');
      await tap('#startBtn', true);
      const angle = await js(`${shot}.angle`), power = await js(`${shot}.power`);
      await tap('[data-act="up"]', true);
      await tap('[data-act="more"]', true);
      assert.equal(await js(`${shot}.angle`), angle + 1);
      assert.equal(await js(`${shot}.power`), power + 1);
      const cannon = await js(`${shot}.id`);
      await tap('[data-act="switch"]', true);
      assert.notEqual(await js(`${shot}.id`), cannon);
      await screenshot(`mobile-${width}`);
      await tap('[data-act="fire"]', true);
      await until(() => js(`__baller.state !== 'aim' || __baller.cur === 1`), 'Touch fire did not launch a projectile');
    });
  }
} finally {
  socket?.close();
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const closed = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await closed;
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}

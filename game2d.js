'use strict';
/* Ballerburg – Block-Edition. Zwei Burgen, zwei Spieler, eine Tastatur.
   Welt: 80 x 45 Blöcke à 12 px. Einheiten der Physik: Blöcke und Sekunden. */
(() => {
  const W = 80, H = 45, S = 12, CW = W * S, CH = H * S;
  const G = 25;            // Schwerkraft in Blöcken/s²
  const R_BOOM = 2.3;      // Explosionsradius in Blöcken
  const HUD_H = 30;
  const ANGLE_MIN = 0, ANGLE_MAX = 85, POWER_MIN = 10, POWER_MAX = 60;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const whoEl = document.getElementById('who');
  const hintEl = document.getElementById('hint');

  const T = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, BEDROCK: 4, COBBLE: 5, PLANKS: 6, GLASS: 7,
              WOOL_R: 8, WOOL_B: 9, LOG: 10, LEAVES: 11, COAL: 12 };
  const HARD = [0, .2, .2, .6, Infinity, .5, .3, 0, .15, .15, .4, 0, .6];
  const NATURAL = new Set([T.GRASS, T.DIRT, T.STONE, T.BEDROCK, T.COAL]);
  const TEAM = [
    { name: 'Rot', color: '#ff5a4e', dark: '#8c1f18', wool: T.WOOL_R,
      keys: 'W/S Winkel · A/D Kraft · Q Kanone wechseln · Leertaste Feuer' },
    { name: 'Blau', color: '#6f8bff', dark: '#26338a', wool: T.WOOL_B,
      keys: '↑/↓ Winkel · ←/→ Kraft · Shift rechts Kanone wechseln · Enter Feuer' },
  ];

  const rand = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- Texturen
  const GREEN = ['#5d9b3a', '#6fb043', '#4f8a30', '#67a83e'];
  const DIRTP = ['#866043', '#79553a', '#96704d', '#6b4a30'];
  const STONEP = ['#7f7f7f', '#8a8a8a', '#747474', '#6a6a6a', '#7b7b7b'];
  const BEDP = ['#565656', '#2f2f2f', '#707070', '#1e1e1e'];
  const COBP = ['#7a7a7a', '#9a9a9a', '#5e5e5e', '#4a4a4a', '#888888'];
  const PLANKP = ['#a8834f', '#9c7744', '#b08a55'];
  const WOOLR = ['#b02e26', '#a12722', '#c0392f'];
  const WOOLB = ['#3c44aa', '#353d9c', '#4650b8'];
  const LOGP = ['#6b5130', '#5a4426', '#7a5d38'];
  const LEAFP = ['#3f7d22', '#2f6a18', '#4d8f2b'];
  const DEBRIS = [null, GREEN.concat(DIRTP), DIRTP, STONEP, BEDP, COBP, PLANKP, ['#dff3ff', '#b9e2ff'],
                  WOOLR, WOOLB, LOGP, LEAFP, STONEP.concat(['#1d1d1d'])];
  const tex = [];

  function makeTextures() {
    for (let t = 1; t <= 12; t++) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const r = rng(t * 977 + 13);
      if (t === T.GLASS) { g.fillStyle = 'rgba(190,225,255,.22)'; g.fillRect(0, 0, S, S); }
      for (let j = 0; j < 6; j++) {
        for (let i = 0; i < 6; i++) {
          let col = null;
          switch (t) {
            case T.GRASS: col = j === 0 ? pick(GREEN, r) : j === 1 ? pick(r() < .5 ? GREEN : DIRTP, r) : pick(DIRTP, r); break;
            case T.DIRT: col = pick(DIRTP, r); break;
            case T.STONE: col = pick(STONEP, r); break;
            case T.BEDROCK: col = pick(BEDP, r); break;
            case T.COBBLE: col = (i === 0 || j === 0) && r() < .5 ? '#4a4a4a' : pick(COBP, r); break;
            case T.PLANKS: col = (j === 2 || j === 5) ? '#6e532e' : (i === (j < 2 ? 4 : 1) ? '#7d5e35' : pick(PLANKP, r)); break;
            case T.GLASS: col = (i === 0 || j === 0 || i === 5 || j === 5) ? '#dff3ff' : ((i === j && i < 3) || (i === j + 1 && i < 3)) ? '#ffffff' : null; break;
            case T.WOOL_R: col = pick(WOOLR, r); break;
            case T.WOOL_B: col = pick(WOOLB, r); break;
            case T.LOG: col = pick(LOGP, r); break;
            case T.LEAVES: col = r() < .12 ? null : pick(LEAFP, r); break;
            case T.COAL: col = r() < .22 ? pick(['#1d1d1d', '#2b2b2b'], r) : pick(STONEP, r); break;
          }
          if (col) { g.fillStyle = col; g.fillRect(i * 2, j * 2, 2, 2); }
        }
      }
      tex[t] = c;
    }
  }

  // ---------------------------------------------------------------- Welt
  const world = new Uint8Array(W * H);
  const get = (x, y) => (x < 0 || x >= W || y < 0) ? T.AIR : (y >= H ? T.BEDROCK : world[y * W + x]);
  const set = (x, y, v) => { if (x >= 0 && x < W && y >= 0 && y < H) world[y * W + x] = v; };
  const wcan = document.createElement('canvas');
  wcan.width = CW; wcan.height = CH;
  const wctx = wcan.getContext('2d');
  let worldDirty = true;

  function renderWorld() {
    wctx.clearRect(0, 0, CW, CH);
    for (let x = 0; x < W; x++) {
      let depth = -1;
      for (let y = 0; y < H; y++) {
        const t = world[y * W + x];
        if (!t) { if (depth > 0) depth = Math.floor(depth / 2); continue; }
        wctx.drawImage(tex[t], x * S, y * S);
        if (NATURAL.has(t)) {
          depth = depth < 0 ? 0 : depth + 1;
          const a = Math.min(.5, depth * .035);
          if (a > 0) { wctx.fillStyle = `rgba(0,0,0,${a})`; wctx.fillRect(x * S, y * S, S, S); }
        }
      }
    }
  }

  function placeTree(x, ground) {
    const hgt = randi(3, 5);
    for (let k = 1; k <= hgt; k++) set(x, ground - k, T.LOG);
    const top = ground - hgt;
    for (let dy = -2; dy <= 1; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 3 || (dy === -2 && Math.abs(dx) > 1)) continue;
        if (!get(x + dx, top + dy)) set(x + dx, top + dy, T.LEAVES);
      }
    }
  }

  // Gelände: Hügel links und rechts für die Burgen, dazwischen Berg oder Tal.
  function generateTerrain() {
    world.fill(0);
    const amp = rand(-4, 12), ph1 = rand(0, 6), ph2 = rand(0, 6);
    const hL = randi(27, 32), hR = randi(27, 32);
    const h = [];
    for (let x = 0; x < W; x++) {
      let v = 31 - amp * Math.exp(-(((x - 40) / 9) ** 2)) + 1.6 * Math.sin(x * .21 + ph1) + 1.1 * Math.sin(x * .47 + ph2);
      if (x <= 18) v = x <= 18 ? hL : v;
      if (x >= 61) v = hR;
      if (x > 18 && x < 25) { const t = (x - 18) / 7; v = hL * (1 - t) + v * t; }
      if (x > 54 && x < 61) { const t = (61 - x) / 7; v = hR * (1 - t) + v * t; }
      h[x] = clamp(Math.round(v), 16, 40);
    }
    for (let x = 0; x < W; x++) {
      for (let y = h[x]; y < H; y++) {
        let t = y === h[x] ? T.GRASS : y < h[x] + 3 ? T.DIRT : T.STONE;
        if (t === T.STONE && Math.random() < .05) t = T.COAL;
        if (y === H - 1 || (y === H - 2 && Math.random() < .5)) t = T.BEDROCK;
        set(x, y, t);
      }
    }
    const trees = [];
    for (let k = randi(1, 3), tries = 0; k > 0 && tries < 30; tries++) {
      const x = randi(23, 56);
      if (trees.some(tx => Math.abs(tx - x) < 5)) continue;
      trees.push(x); placeTree(x, h[x]); k--;
    }
    return { hL, hR };
  }

  // Burg der linken Seite; die rechte ist gespiegelt.
  // C Bruchstein, G Glas, P Bretter, W Wolle (Teamfarbe), K König, 1/2 Kanonen
  const CASTLE = [
    'W.W...........',
    'CCC...........',
    'CGC...........',
    'CCCC.C.2......',
    'CGCCCCCCC...1.',
    'CGCC.K..CCCCCC',
    'CCCC.K..CCGCGC',
    'CGCPPPPPPCCCCC',
  ];

  const players = [{}, {}];

  function buildCastle(owner, x0, ground) {
    const tpl = owner === 0 ? CASTLE : CASTLE.map(r => [...r].reverse().join(''));
    const y0 = ground - tpl.length;
    const p = players[owner];
    p.king = null; p.cannons = []; p.sel = 0; p.trail = [];
    tpl.forEach((row, r) => [...row].forEach((ch, c) => {
      const x = x0 + c, y = y0 + r;
      if (ch === 'C') set(x, y, T.COBBLE);
      else if (ch === 'G') set(x, y, T.GLASS);
      else if (ch === 'P') set(x, y, T.PLANKS);
      else if (ch === 'W') set(x, y, TEAM[owner].wool);
      else if (ch === 'K' && !p.king) p.king = { x, y, alive: true, fall: 0 };
      else if (ch === '1' || ch === '2') p.cannons.push({ id: +ch, x, y, angle: 45, power: 40, alive: true, fall: 0 });
    }));
    p.cannons.sort((a, b) => a.id - b.id);
  }

  // ---------------------------------------------------------------- Zustand
  let cur = 0, wind = 0, state = 'menu', proj = null, particles = [], banner = null;
  let shake = 0, waitT = 0, clouds = [], overReason = '';
  const holds = new Map();

  function setupRound() {
    const { hL, hR } = generateTerrain();
    buildCastle(0, 4, hL);
    buildCastle(1, W - 4 - CASTLE[0].length, hR);
    cur = Math.random() < .5 ? 0 : 1;
    wind = Math.round(rand(-3, 3) * 2) / 2;
    proj = null; particles = []; banner = null; worldDirty = true;
    clouds = Array.from({ length: 6 }, () => makeCloud(rand(0, CW)));
  }

  function makeCloud(x) {
    const cells = [], w = randi(4, 8);
    for (let i = 0; i < w; i++) {
      cells.push([i, 1]);
      if (i > 0 && i < w - 1 && Math.random() < .6) cells.push([i, 0]);
    }
    return { x, y: rand(40, 150), cells };
  }

  const activeCannon = () => players[cur].cannons[players[cur].sel];

  function startGame() {
    sfx.init();
    if (state === 'over') setupRound();
    overlay.classList.add('hidden');
    state = 'aim';
    announceTurn();
  }

  function announceTurn() {
    holds.clear();
    whoEl.textContent = `Am Zug: ${TEAM[cur].name}`;
    whoEl.style.color = TEAM[cur].color;
    hintEl.textContent = TEAM[cur].keys;
    showBanner(`${TEAM[cur].name} ist am Zug`);
  }

  function showBanner(text, t = 1.6) { banner = { text, t, max: t }; }

  function step(act, amount) {
    const c = activeCannon();
    if (!c || !c.alive) return;
    if (act === 'up') c.angle = clamp(c.angle + amount, ANGLE_MIN, ANGLE_MAX);
    if (act === 'down') c.angle = clamp(c.angle - amount, ANGLE_MIN, ANGLE_MAX);
    if (act === 'more') c.power = clamp(c.power + amount, POWER_MIN, POWER_MAX);
    if (act === 'less') c.power = clamp(c.power - amount, POWER_MIN, POWER_MAX);
  }

  function switchCannon() {
    const p = players[cur];
    for (let k = 1; k <= p.cannons.length; k++) {
      const i = (p.sel + k) % p.cannons.length;
      if (p.cannons[i].alive) { p.sel = i; return; }
    }
  }

  function press(act, src) {
    if (state !== 'aim') return;
    if (act === 'fire') fire();
    else if (act === 'switch') switchCannon();
    else { step(act, 1); holds.set(src, { act, t0: performance.now() }); }
  }
  const release = src => holds.delete(src);

  // ---------------------------------------------------------------- Schuss
  function pivot(c) { return { x: c.x + .5, y: c.y + .62 }; }

  function fire() {
    const c = activeCannon();
    if (state !== 'aim' || !c || !c.alive) return;
    const dir = cur === 0 ? 1 : -1, a = c.angle * Math.PI / 180, pv = pivot(c);
    const x = pv.x + dir * Math.cos(a) * .9, y = pv.y - Math.sin(a) * .9;
    proj = { x, y, vx: dir * Math.cos(a) * c.power, vy: -Math.sin(a) * c.power, t: 0, src: c };
    players[cur].trail = [];
    holds.clear();
    state = 'flight';
    sfx.shot();
    for (let i = 0; i < 10; i++) {
      particles.push({ x: x * S, y: y * S, vx: dir * rand(10, 80) + rand(-20, 20), vy: rand(-60, 10),
                       life: rand(.4, .9), max: .9, c: pick(['#dddddd', '#bbbbbb', '#999999']), s: randi(4, 7), g: -30 });
    }
  }

  function hitEntity(cx, cy) {
    for (const p of players) {
      if (p.king.alive && p.king.x === cx && (p.king.y === cy || p.king.y + 1 === cy)) return true;
      for (const c of p.cannons) {
        if (c.alive && c.x === cx && c.y === cy && !(c === proj.src && proj.t < .2)) return true;
      }
    }
    return false;
  }

  function stepProj(dt) {
    const sub = Math.ceil(dt * 240), h = dt / sub;
    for (let i = 0; i < sub; i++) {
      proj.vx += wind * h;
      proj.vy += G * h;
      proj.x += proj.vx * h;
      proj.y += proj.vy * h;
      proj.t += h;
      if (proj.x < -3 || proj.x > W + 3 || proj.y > H + 2) { miss(); return; }
      if (proj.y < 0) continue;
      const cx = Math.floor(proj.x), cy = Math.floor(proj.y);
      if (get(cx, cy) || hitEntity(cx, cy)) { explode(proj.x, proj.y); return; }
    }
    const tr = players[cur].trail;
    tr.push({ x: proj.x, y: proj.y });
    if (tr.length > 400) tr.shift();
  }

  function miss() {
    proj = null; state = 'boom'; waitT = .7;
    showBanner('Daneben!', 1.2);
  }

  function debris(x, y, colors, n, speed = 1) {
    for (let i = 0; i < n; i++) {
      particles.push({ x: x * S, y: y * S, vx: rand(-130, 130) * speed, vy: rand(-240, -40) * speed,
                       life: rand(.5, 1.2), max: 1.2, c: pick(colors), s: randi(3, 5), g: 600 });
    }
  }

  function explode(x, y) {
    proj = null; state = 'boom'; waitT = 1.3; shake = .35;
    sfx.boom();
    for (let yy = Math.floor(y - R_BOOM - 1); yy <= y + R_BOOM + 1; yy++) {
      for (let xx = Math.floor(x - R_BOOM - 1); xx <= x + R_BOOM + 1; xx++) {
        if (yy < 0 || yy >= H) continue;
        const t = get(xx, yy);
        if (!t || t === T.BEDROCK) continue;
        const d = Math.hypot(xx + .5 - x, yy + .5 - y);
        if (d < R_BOOM * (1 - HARD[t] * .5) + Math.random() * .4) {
          set(xx, yy, T.AIR);
          debris(xx + .5, yy + .5, DEBRIS[t], 3);
        }
      }
    }
    worldDirty = true;
    for (let i = 0; i < 34; i++) {
      particles.push({ x: x * S, y: y * S, vx: rand(-1, 1) * 190, vy: rand(-1, 1) * 190, life: rand(.2, .6), max: .6,
                       c: pick(['#fff3b0', '#ffb347', '#ff6a00', '#ffd23f', '#888888']), s: randi(4, 8), g: -40 });
    }
    let msg = 'Treffer!', prio = 0;
    players.forEach((p, i) => {
      const k = p.king;
      if (k.alive && Math.hypot(k.x + .5 - x, k.y + 1 - y) < R_BOOM * .9) {
        k.alive = false;
        debris(k.x + .5, k.y + 1, [TEAM[i].color, TEAM[i].dark, '#f2c230'], 24, 1.2);
        msg = i === cur ? 'Autsch! Der eigene König ist getroffen!' : `Der König von ${TEAM[i].name} ist getroffen!`;
        prio = 2;
      }
      for (const c of p.cannons) {
        if (c.alive && Math.hypot(c.x + .5 - x, c.y + .5 - y) < R_BOOM * .85) {
          c.alive = false;
          debris(c.x + .5, c.y + .5, ['#2b2b2b', '#3a3a3a', '#5a3d1e'], 14);
          if (prio < 1) { msg = i === cur ? 'Eigene Kanone zerstört!' : `Kanone von ${TEAM[i].name} zerstört!`; prio = 1; }
        }
      }
    });
    showBanner(msg, prio ? 2 : 1.2);
  }

  // König und Kanonen fallen, wenn der Block darunter weggesprengt wurde.
  function settle(dt) {
    let falling = false;
    for (const p of players) {
      const ents = [p.king, ...p.cannons];
      for (const e of ents) {
        if (!e.alive) continue;
        const below = e === p.king ? e.y + 2 : e.y + 1;
        if (get(e.x, below)) { e.fall = 0; continue; }
        falling = true;
        e.fall += dt;
        while (e.fall > .05 && !get(e.x, (e === p.king ? e.y + 2 : e.y + 1))) { e.y++; e.fall -= .05; }
        if (e.y > H) e.alive = false;
      }
    }
    return falling;
  }

  function endTurn() {
    const lost = players.map(p => !p.king.alive || !p.cannons.some(c => c.alive));
    if (lost[0] || lost[1]) {
      state = 'over';
      const why = i => (!players[i].king.alive ? `Der König von ${TEAM[i].name} ist gefallen.` : `Alle Kanonen von ${TEAM[i].name} sind zerstört.`);
      if (lost[0] && lost[1]) showOver(-1, `${why(0)} ${why(1)}`);
      else showOver(lost[0] ? 1 : 0, why(lost[0] ? 0 : 1));
      return;
    }
    cur = 1 - cur;
    wind = clamp(Math.round((wind + rand(-1.5, 1.5)) * 2) / 2, -5, 5);
    const p = players[cur];
    if (!p.cannons[p.sel].alive) switchCannon();
    state = 'aim';
    announceTurn();
  }

  // ---------------------------------------------------------------- Overlay
  function showMenu() {
    overlay.innerHTML = `
      <h1>BALLERBURG</h1>
      <p>Block-Edition für 2 Spieler an einer Tastatur</p>
      <div class="keys">
        <div><b style="color:${TEAM[0].color}">Rot (links)</b><br>W/S Winkel · A/D Kraft<br>Q Kanone wechseln<br>Leertaste Feuer</div>
        <div><b style="color:${TEAM[1].color}">Blau (rechts)</b><br>↑/↓ Winkel · ←/→ Kraft<br>Shift rechts Kanone wechseln<br>Enter Feuer</div>
      </div>
      <p>Schießt abwechselnd. Wer den König des Gegners trifft oder alle seine Kanonen zerstört, gewinnt.
         Der Wind ändert sich jede Runde – die Wolken zeigen ihn an.</p>
      <p>Kurz tippen = 1 Schritt, gedrückt halten = schneller.</p>
      <button type="button" id="startBtn">Spiel starten</button>`;
    overlay.classList.remove('hidden');
    document.getElementById('startBtn').addEventListener('click', startGame);
  }

  function showOver(winner, reason) {
    overReason = reason;
    const title = winner < 0 ? 'Unentschieden!'
      : `<span style="color:${TEAM[winner].color}">${TEAM[winner].name}</span> gewinnt!`;
    overlay.innerHTML = `<h2>${title}</h2><p>${reason}</p>
      <button type="button" id="startBtn">Neue Runde</button>`;
    overlay.classList.remove('hidden');
    document.getElementById('startBtn').addEventListener('click', startGame);
    whoEl.textContent = '';
    hintEl.textContent = '';
  }

  // ---------------------------------------------------------------- Eingabe
  const KEYS = {
    KeyW: [0, 'up'], KeyS: [0, 'down'], KeyA: [0, 'less'], KeyD: [0, 'more'], KeyQ: [0, 'switch'], Space: [0, 'fire'],
    ArrowUp: [1, 'up'], ArrowDown: [1, 'down'], ArrowLeft: [1, 'less'], ArrowRight: [1, 'more'],
    ShiftRight: [1, 'switch'], Enter: [1, 'fire'], NumpadEnter: [1, 'fire'],
  };

  addEventListener('keydown', e => {
    if (e.code === 'KeyM') { sfx.toggle(); return; }
    if (state === 'menu' || state === 'over') {
      if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); startGame(); }
      return;
    }
    const m = KEYS[e.code];
    if (!m) return;
    e.preventDefault();
    if (e.repeat || m[0] !== cur) return;
    press(m[1], 'k' + e.code);
  });
  addEventListener('keyup', e => release('k' + e.code));
  addEventListener('blur', () => holds.clear());

  document.querySelectorAll('#controls button').forEach(b => {
    const act = b.dataset.act, src = 'b' + act;
    b.addEventListener('pointerdown', e => { e.preventDefault(); press(act, src); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => release(src));
  });

  // ---------------------------------------------------------------- Ton
  const sfx = (() => {
    let ac = null, noise = null, muted = false;
    function init() {
      if (ac) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    function burst(dur, freq, vol) {
      if (!ac || muted) return;
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
      s.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(.001, t + dur);
      s.connect(f); f.connect(g); g.connect(ac.destination);
      s.start(t); s.stop(t + dur);
    }
    return {
      init,
      shot: () => burst(.25, 1800, .5),
      boom: () => { burst(.9, 450, .9); burst(.25, 3000, .3); },
      toggle() { muted = !muted; showBanner(muted ? 'Ton aus' : 'Ton an', 1); },
    };
  })();

  // ---------------------------------------------------------------- Zeichnen
  const KING = ['Y.YY.Y', 'YYYYYY', 'SSSSSS', 'SESSES', 'SSSSSS', 'SwwwwS',
                'TTTTTT', 'TYTTYT', 'TTTTTT', 'TTTTTT', 'DTTTTD', 'DD..DD'];

  function drawKing(k, i) {
    const pal = { Y: '#f2c230', S: '#e8b48a', E: '#222222', w: '#eeeeee', T: TEAM[i].color, D: TEAM[i].dark };
    KING.forEach((row, j) => [...row].forEach((ch, c) => {
      if (ch === '.') return;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(k.x * S + c * 2, k.y * S + j * 2, 2, 2);
    }));
  }

  function drawCannon(c, owner, now) {
    const dir = owner === 0 ? 1 : -1, px = c.x * S, py = c.y * S, a = c.angle * Math.PI / 180;
    ctx.fillStyle = '#5a3d1e'; ctx.fillRect(px + 1, py + 8, 10, 3);
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(px + 1, py + 9, 3, 3); ctx.fillRect(px + 8, py + 9, 3, 3);
    ctx.save();
    ctx.translate(px + 6, py + .62 * S);
    ctx.rotate(Math.atan2(-Math.sin(a), dir * Math.cos(a)));
    ctx.fillStyle = '#3a3a3a'; ctx.fillRect(-2, -3, 12, 6);
    ctx.fillStyle = '#5c5c5c'; ctx.fillRect(-2, -3, 12, 2);
    ctx.fillStyle = '#1f1f1f'; ctx.fillRect(9, -3, 2, 6);
    ctx.restore();
    const active = state === 'aim' && owner === cur && players[owner].cannons[players[owner].sel] === c;
    if (active) {
      const pv = pivot(c);
      ctx.fillStyle = TEAM[owner].color;
      const n = Math.round(c.power / 5);
      for (let i = 0; i < n; i++) {
        const d = 16 + i * 6;
        ctx.globalAlpha = 1 - i / (n + 2);
        ctx.fillRect(pv.x * S + dir * Math.cos(a) * d - 1, pv.y * S - Math.sin(a) * d - 1, 3, 3);
      }
      ctx.globalAlpha = 1;
      if (now % 700 < 450) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px + 2, py - 14, 8, 2); ctx.fillRect(px + 4, py - 12, 4, 2); ctx.fillRect(px + 5, py - 10, 2, 2);
      }
    }
  }

  function drawHUD() {
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(0, 0, CW, HUD_H);
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.textBaseline = 'middle';
    players.forEach((p, i) => {
      const c = p.cannons[p.sel];
      const alive = p.cannons.filter(k => k.alive).length;
      const mark = i === cur && (state === 'aim' || state === 'flight') ? '▶ ' : '';
      const txt = `${mark}${TEAM[i].name.toUpperCase()}  Winkel ${Math.round(c.angle)}°  Kraft ${Math.round(c.power)}  Kanonen ${alive}/${p.cannons.length}`;
      ctx.fillStyle = TEAM[i].color;
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.fillText(txt, i === 0 ? 10 : CW - 10, HUD_H / 2 + 1);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(wind === 0 ? 'Windstill' : `Wind ${Math.abs(wind).toFixed(1).replace('.', ',')}`, CW / 2, HUD_H / 2 + 1);
    if (wind !== 0) {
      const d = Math.sign(wind), len = Math.abs(wind) * 8, x0 = CW / 2 + d * 48, y = HUD_H / 2 - 2;
      ctx.fillRect(Math.min(x0, x0 + d * len), y, len, 4);
      const tip = x0 + d * len;
      ctx.fillRect(tip, y - 3, d * 3, 10);
      ctx.fillRect(tip + d * 3, y - 1, d * 3, 6);
    }
  }

  function draw(now) {
    if (worldDirty) { renderWorld(); worldDirty = false; }
    ctx.save();
    if (shake > 0) ctx.translate(randi(-4, 4) * shake * 2, randi(-4, 4) * shake * 2);
    const sky = ctx.createLinearGradient(0, 0, 0, CH);
    sky.addColorStop(0, '#78a7ff'); sky.addColorStop(1, '#c4dcff');
    ctx.fillStyle = sky; ctx.fillRect(-10, -10, CW + 20, CH + 20);
    ctx.fillStyle = '#fff6a8'; ctx.fillRect(800, 48, 48, 48);
    ctx.fillStyle = '#ffe55c'; ctx.fillRect(806, 54, 36, 36);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const cl of clouds) for (const [i, j] of cl.cells) ctx.fillRect(Math.round(cl.x + i * S), Math.round(cl.y + j * S), S, S);
    ctx.drawImage(wcan, 0, 0);

    if (state === 'aim') {
      ctx.fillStyle = TEAM[cur].color;
      ctx.globalAlpha = .35;
      players[cur].trail.forEach((p, i) => { if (i % 3 === 0) ctx.fillRect(p.x * S - 1, p.y * S - 1, 3, 3); });
      ctx.globalAlpha = 1;
    }
    players.forEach((p, i) => {
      if (p.king.alive) drawKing(p.king, i);
      p.cannons.forEach(c => { if (c.alive) drawCannon(c, i, now); });
    });
    if (proj) {
      const tr = players[cur].trail;
      for (let i = Math.max(0, tr.length - 12); i < tr.length; i++) {
        ctx.globalAlpha = (i - tr.length + 13) / 16;
        ctx.fillStyle = '#d8d8d8';
        ctx.fillRect(tr[i].x * S - 2, tr[i].y * S - 2, 4, 4);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#1a1a1a'; ctx.fillRect(proj.x * S - 3, proj.y * S - 3, 6, 6);
      ctx.fillStyle = '#555555'; ctx.fillRect(proj.x * S - 3, proj.y * S - 3, 2, 2);
    }
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    drawHUD();
    if (banner && state !== 'menu') {
      ctx.globalAlpha = clamp(banner.t / .4, 0, 1);
      ctx.font = 'bold 30px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000'; ctx.fillText(banner.text, CW / 2 + 3, 83);
      ctx.fillStyle = '#ffffff'; ctx.fillText(banner.text, CW / 2, 80);
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- Schleife
  function update(dt, now) {
    for (const cl of clouds) {
      cl.x += wind * 6 * dt;
      if (cl.x > CW + 20) cl.x = -120;
      if (cl.x < -120) cl.x = CW + 20;
    }
    for (const p of particles) { p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    shake = Math.max(0, shake - dt);
    if (banner && (banner.t -= dt) <= 0) banner = null;

    if (state === 'aim') {
      for (const hd of holds.values()) {
        if (now - hd.t0 > 300) step(hd.act, (hd.act === 'up' || hd.act === 'down' ? 40 : 20) * dt);
      }
    }
    if (state === 'flight' && proj) stepProj(dt);
    const falling = state === 'menu' ? false : settle(dt);
    if (state === 'boom') {
      waitT -= dt;
      if (waitT <= 0 && !falling) endTurn();
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    update(dt, now);
    draw(now);
    requestAnimationFrame(frame);
  }

  makeTextures();
  setupRound();
  showMenu();
  requestAnimationFrame(frame);

  // Kleiner Testzugang für automatisierte Prüfungen (ohne Einfluss aufs Spiel).
  window.__ballerburg = {
    get state() { return state; }, get cur() { return cur; }, get wind() { return wind; },
    set wind(v) { wind = v; }, players, get: (x, y) => get(x, y), fire, startGame, step, switchCannon,
    tick: dt => update(dt, performance.now()),
  };
})();

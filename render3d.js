// render3d.js – Three.js renderer for Ballerburg
// Reads window.__baller state, renders with Three.js on its own canvas
// ponytail: direct THREE import in module – no preload dance

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.163.0/build/three.module.js';

let scene, camera, renderer, clock;
let blockMeshes = {}, cloudMesh, entities = {};
let particleMesh, trailPoints, aimDots;
let blockMats = {};
const isTransparent = new Set([10]); // GLASS
const blockGeo = new THREE.BoxGeometry(1, 1, 1);
const MAX_INSTANCES = 4000;
const BW = 1;

// Shared temp objects (set in init3d)
let _tmpMat, _tmpColor;

// Expose init for game3d.js to call
window._r3dInit = function(canvas) {
  try { init3d(canvas); }
  catch(e) {
    const ov = document.getElementById('overlay');
    if(ov) ov.innerHTML = `<h2 style="color:red">3D init error</h2><pre>${e.message}\n${e.stack?.split('\n')[1]}</pre>`;
    throw e;
  }
};

function makeBlockTexture(base, noise, edge) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 16, 16);
  const d = x.getImageData(0, 0, 16, 16);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (Math.random() - 0.5) * noise;
    d.data[i] = Math.min(255, Math.max(0, d.data[i] + n));
    d.data[i+1] = Math.min(255, Math.max(0, d.data[i+1] + n));
    d.data[i+2] = Math.min(255, Math.max(0, d.data[i+2] + n));
    const px = (i / 4) % 16, py = Math.floor(i / 4 / 16);
    if (px === 0 || py === 0 || px === 15 || py === 15) {
      d.data[i] = Math.max(0, d.data[i] - edge);
      d.data[i+1] = Math.max(0, d.data[i+1] - edge);
      d.data[i+2] = Math.max(0, d.data[i+2] - edge);
    }
  }
  x.putImageData(d, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex });
}

function buildMaterials() {
  blockMats[1]  = makeBlockTexture('#6abf4b', 35, 6);  // GRASS
  blockMats[2]  = makeBlockTexture('#8b5e3c', 30, 5);  // DIRT
  blockMats[3]  = makeBlockTexture('#888888', 40, 8);  // STONE
  blockMats[4]  = makeBlockTexture('#6a6a6a', 35, 6);  // COBBLE
  blockMats[5]  = makeBlockTexture('#a67c52', 25, 4);  // WOOD
  blockMats[6]  = makeBlockTexture('#5d4037', 30, 5);  // LOG
  blockMats[7]  = makeBlockTexture('#3a7a3a', 30, 5);  // LEAVES
  blockMats[8]  = makeBlockTexture('#e74c3c', 20, 3);  // TEAM0_WOOL
  blockMats[9]  = makeBlockTexture('#3498db', 20, 3);  // TEAM1_WOOL
  blockMats[10] = new THREE.MeshStandardMaterial({ map: makeBlockTexture('#aaddff', 10, 2).map, transparent: true, opacity: 0.7 });
  blockMats[11] = makeBlockTexture('#a67c52', 20, 4);  // PLANKS
  blockMats[12] = makeBlockTexture('#333333', 40, 8);  // BEDROCK
  blockMats[13] = makeBlockTexture('#555555', 35, 6);  // COAL
  blockMats[14] = makeBlockTexture('#aa8866', 25, 5);  // IRON
}

function init3d(canvas) {
  canvas.style.display = 'none';
  const container = canvas.parentElement;
  const W = 960, totalH = 572;

  // Temp objects
  _tmpMat = new THREE.Matrix4();
  _tmpColor = new THREE.Color();

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(W, totalH, false);
  renderer.domElement.className = 'game-view';
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  container.insertBefore(renderer.domElement, canvas.nextSibling);

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#78a7ff');
  scene.fog = new THREE.Fog('#c4dcff', 500, 1100);

  // Camera – angled side view
  camera = new THREE.PerspectiveCamera(40, W / totalH, 1, 2000);
  camera.position.set(40, 75, 67);
  camera.lookAt(40, 21, 0);

  // Lighting
  scene.add(new THREE.AmbientLight(0x9ec0ff, 0.7));
  const sun = new THREE.DirectionalLight(0xfff5e0, 1.4);
  sun.position.set(400, 400, 300); scene.add(sun);
  const fl = new THREE.DirectionalLight(0x8899cc, 0.3); fl.position.set(-200, 200, -100); scene.add(fl);

  // Sky dome
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(700, 16, 8),
    new THREE.MeshBasicMaterial({ color: 0x78a7ff, side: THREE.BackSide }));
  skyMesh.position.set(40, 200, 0); scene.add(skyMesh);

  // Sun
  const sunMesh = new THREE.Mesh(new THREE.CircleGeometry(20, 8),
    new THREE.MeshBasicMaterial({ color: 0xffee88 }));
  sunMesh.position.set(200, 450, -300); sunMesh.lookAt(camera.position); scene.add(sunMesh);

  // Materials
  buildMaterials();
  for (const t in blockMats) {
    const mat = blockMats[t];
    const mesh = new THREE.InstancedMesh(blockGeo, mat, MAX_INSTANCES);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.visible = false;
    mesh.material.transparent = isTransparent.has(+t);
    mesh.material.depthWrite = !isTransparent.has(+t);
    scene.add(mesh); blockMeshes[t] = mesh;
  }

  // Clouds
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  cloudMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cloudMat, 100);
  cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cloudMesh.count = 0; cloudMesh.visible = false; scene.add(cloudMesh);

  // Kings and cannons
  entities.pieces = new THREE.Group(); scene.add(entities.pieces);

  // Projectile
  entities.projectile = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.3 })
  );
  entities.projectile.visible = false; scene.add(entities.projectile);

  // Trail
  const trailMax = 400;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(trailMax * 3), 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(trailMax * 3), 3));
  trailPoints = new THREE.Points(trailGeo, new THREE.PointsMaterial({ size: 3, vertexColors: true, transparent: true, opacity: 0.7 }));
  trailPoints.visible = false; scene.add(trailPoints);

  // Particles
  particleMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.3, 0.3, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true }), 500
  );
  particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  particleMesh.count = 0; particleMesh.visible = false; scene.add(particleMesh);

  // HUD canvas
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = W; hudCanvas.height = 32;
  hudCanvas.className = 'game-hud';
  container.appendChild(hudCanvas);
  entities.hudCtx = hudCanvas.getContext('2d');

  clock = new THREE.Clock();
  window._r3d = { draw: renderFrame };
}

function gameTo3D(x, y) { return [x * BW, (45 - y) * BW, 0]; }

function rebuildWorld() {
  const b = window.__baller;
  if (!b || !b.world) return;
  for (const t in blockMeshes) { blockMeshes[t].count = 0; blockMeshes[t].visible = false; }
  for (let y = 0; y < 45; y++) {
    for (let x = 0; x < 80; x++) {
      const t = b.world[y * 80 + x];
      if (!t || !blockMeshes[t]) continue;
      const mesh = blockMeshes[t];
      const i = mesh.count;
      if (i >= MAX_INSTANCES) break;
      const [wx, wy] = gameTo3D(x, y);
      _tmpMat.makeTranslation(wx, wy, 0);
      mesh.setMatrixAt(i, _tmpMat);
      mesh.count++; mesh.visible = true;
    }
  }
  for (const m of Object.values(blockMeshes)) m.instanceMatrix.needsUpdate = true;
}

function renderPieces(b, activeTeam) {
  const pieces = entities.pieces;
  pieces.traverse(node => {
    if (node.isMesh) { node.geometry.dispose(); node.material.dispose(); }
  });
  pieces.clear();
  for (let i = 0; i < 2; i++) {
    const p = b.players[i], k = p.king, dir = i === 0 ? 1 : -1;
    const col = i === 0 ? 0xe74c3c : 0x3498db;
    if (k.alive) {
      const [wx, wy] = gameTo3D(k.x + 0.5, k.y + 1);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 0.6), new THREE.MeshStandardMaterial({ color: col }));
      body.position.set(wx, wy, 0); pieces.add(body);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.7), new THREE.MeshStandardMaterial({ color: 0xf2c230 }));
      crown.position.set(wx, wy + 0.62, 0); pieces.add(crown);
      const face = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.1), new THREE.MeshStandardMaterial({ color: 0xe8b48a }));
      face.position.set(wx, wy + 0.25, 0.3); pieces.add(face);
      for (const dx of [-0.1, 0.1]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        eye.position.set(wx + dx, wy + 0.3, 0.35); pieces.add(eye);
      }
    }
    for (const c of p.cannons) {
      if (!c.alive) continue;
      const [wx, wy] = gameTo3D(c.x + 0.5, c.y + 0.62);
      const group = new THREE.Group(); group.position.set(wx, wy, 0);
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.25, 0.6), new THREE.MeshStandardMaterial({ color: 0x5a3d1e })));
      for (const dx of [-0.35, 0.35]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0x2b2b2b }));
        wheel.rotation.x = Math.PI / 2; wheel.position.set(dx, -0.1, 0); group.add(wheel);
      }
      const angle = c.angle * Math.PI / 180;
      const pivot = new THREE.Group();
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.0, 6), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, metalness: 0.4 }));
      barrel.rotation.z = Math.PI / 2; barrel.position.x = dir * 0.5; pivot.add(barrel);
      pivot.rotation.z = dir * angle;
      group.add(pivot);
      if (i === activeTeam && p.cannons[p.sel] === c) {
        const n = Math.round(c.power / 5);
        for (let d = 0; d < n; d++) {
          const dist = 1.5 + d * 0.6;
          const dot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 - d / (n + 2) }));
          dot.position.set(dir * dist * Math.cos(angle), dist * Math.sin(angle), 0);
          group.add(dot);
        }
      }
      pieces.add(group);
    }
  }
}

function renderFrame(now, worldDirty) {
  const b = window.__baller;
  if (!scene || !b) return;

  if (worldDirty) rebuildWorld();

  // Clouds
  let ci = 0;
  if (b.clouds) {
    for (const cl of b.clouds) {
      for (const [cx, cy] of cl.cells) {
        _tmpMat.makeScale(1, cy === 0 ? 0.5 : 1, 0.3);
        _tmpMat.setPosition(cl.x / 12 + cx, 45 - cl.y / 12 - cy, -8);
        cloudMesh.setMatrixAt(ci++, _tmpMat);
      }
    }
    cloudMesh.count = ci; cloudMesh.visible = ci > 0;
    cloudMesh.instanceMatrix.needsUpdate = true;
  }

  // Rebuild these meshes only when the pieces or aiming markers have changed.
  const activeTeam = b.state === 'aim' || b.state === 'flight' ? b.cur : -1;
  const pieceState = JSON.stringify([activeTeam, b.players.map(p => [p.king, p.sel,
    p.cannons.map(c => [c.x, c.y, c.alive, c.angle, c.power])])]);
  if (pieceState !== entities.pieceState) {
    entities.pieceState = pieceState;
    renderPieces(b, activeTeam);
  }

  // Projectile
  if (b.proj) {
    const [px, py] = gameTo3D(b.proj.x, b.proj.y);
    entities.projectile.position.set(px, py, 0); entities.projectile.visible = true;
    // Trail
    const trail = b.players[b.cur].trail || [];
    const showLen = Math.min(trail.length, 30);
    const pos = trailPoints.geometry.attributes.position.array;
    const col = trailPoints.geometry.attributes.color.array;
    let ti = 0;
    for (let i = Math.max(0, trail.length - showLen); i < trail.length; i++) {
      const [tx, ty] = gameTo3D(trail[i].x, trail[i].y);
      pos[ti * 3] = tx; pos[ti * 3 + 1] = ty; pos[ti * 3 + 2] = 0;
      const a = (i - trail.length + showLen + 1) / (showLen + 1);
      col[ti * 3] = 0.7 * a; col[ti * 3 + 1] = 0.7 * a; col[ti * 3 + 2] = 0.7 * a;
      ti++;
    }
    trailPoints.geometry.attributes.position.needsUpdate = true;
    trailPoints.geometry.attributes.color.needsUpdate = true;
    trailPoints.geometry.setDrawRange(0, ti);
    trailPoints.visible = ti > 0;
  } else {
    entities.projectile.visible = false; trailPoints.visible = false;
  }

  // Particles
  let pi = 0;
  if (b.particles) {
    for (const p of b.particles) {
      const [px, py] = gameTo3D(p.x / 12, p.y / 12);
      const s = (p.s / 12) * Math.max(0, p.life / p.max);
      _tmpMat.makeTranslation(px, py, 0);
      _tmpMat.scale(new THREE.Vector3(s, s, s));
      particleMesh.setMatrixAt(pi, _tmpMat);
      _tmpColor.set(p.c).multiplyScalar(Math.max(0, p.life / p.max));
      particleMesh.setColorAt(pi, _tmpColor);
      pi++;
    }
    particleMesh.count = pi; particleMesh.visible = pi > 0;
    particleMesh.instanceMatrix.needsUpdate = true;
    const colAttr = particleMesh.geometry.attributes.color;
    if (colAttr) colAttr.needsUpdate = true;
  }

  // HUD
  const ctx = entities.hudCtx;
  if (ctx) {
    const w = ctx.canvas.clientWidth;
    if (ctx.canvas.width !== w) ctx.canvas.width = w;
    const compact = w < 760;
    ctx.clearRect(0, 0, w, 32);
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(0, 0, w, 32);
    ctx.font = `bold ${compact ? 12 : 14}px "Courier New", monospace`; ctx.textBaseline = 'middle';
    const teamCols = ['#ff7667', '#72caff'], teamNames = ['ROT', 'BLAU'];
    for (let i = 0; i < 2; i++) {
      const p = b.players[i], c = p.cannons[p.sel];
      const alive = p.cannons.filter(k => k.alive).length;
      const mark = i === b.cur && (b.state === 'aim' || b.state === 'flight') ? '▶ ' : '';
      const angle = Math.round(c.angle), power = Math.round(c.power);
      const txt = compact ? `${mark}${teamNames[i]} ${angle}° · ${power} · ${alive}/${p.cannons.length}`
        : `${mark}${teamNames[i]}  Winkel ${angle}°  Kraft ${power}  Kanonen ${alive}/${p.cannons.length}`;
      ctx.fillStyle = teamCols[i];
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.fillText(txt, i === 0 ? 8 : w - 8, compact ? 8 : 17);
    }
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
    const wind = b.wind === 0 ? 'Windstill' : `Wind ${b.wind < 0 ? '←' : '→'} ${Math.abs(b.wind).toFixed(1).replace('.', ',')}`;
    ctx.fillText(wind, w / 2, compact ? 24 : 17);
    if (b.banner && b.state !== 'menu') {
      ctx.globalAlpha = Math.max(0, b.banner.t / 0.4);
      ctx.font = 'bold 24px "Courier New", monospace';
      ctx.fillStyle = '#000'; ctx.fillText(b.banner.text, 482, 20);
      ctx.fillStyle = '#fff'; ctx.fillText(b.banner.text, 480, 18);
      ctx.globalAlpha = 1;
    }
  }

  renderer.render(scene, camera);
}

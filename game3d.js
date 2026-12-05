// game3d.js – Ballerburg 2D logic (rendering delegated to render3d.js)
// ponytail: ES module – globals via globalThis for cross-env compat
const ball = (() => {
  const g = globalThis;
  // ---------------------------------------------------------------- Config
  const S = 12, W = 80, H = 45, CW = W * S, CH = H * S, HUD_H = 32;
  const G = 25, R_BOOM = 2, ANGLE_MIN = 5, ANGLE_MAX = 85, POWER_MIN = 10, POWER_MAX = 70;

  const T = { AIR:0, GRASS:1, DIRT:2, STONE:3, COBBLE:4, WOOD:5, LOG:6, LEAVES:7,
    TEAM0_WOOL:8, TEAM1_WOOL:9, GLASS:10, PLANKS:11, BEDROCK:12, COAL:13, IRON:14 };
  const TEAM = [{ name:'Rot', color:'#e74c3c', dark:'#992211', wool:T.TEAM0_WOOL, keys:'W/S · A/D · Q · Leertaste' },
               { name:'Blau', color:'#3498db', dark:'#1a5276', wool:T.TEAM1_WOOL, keys:'↑/↓ · ←/→ → Shift · Enter' }];
  const NATURAL = new Set([T.GRASS, T.DIRT, T.STONE, T.COAL, T.IRON]);
  const DEBRIS = { [T.GRASS]:['#6abf4b','#5aa53b'], [T.DIRT]:['#8b5e3c','#7a4d2b'], [T.STONE]:['#888','#777'],
    [T.COBBLE]:['#6a6a6a','#5a5a5a'], [T.LOG]:['#4e342e','#3e2420'], [T.LEAVES]:['#3a7a3a','#2a6a2a'],
    [T.GLASS]:['#aaddff','#88ccff'], [T.PLANKS]:['#a67c52','#966c42'], [T.WOOD]:['#a67c52','#966c42'],
    [T.TEAM0_WOOL]:[TEAM[0].color,TEAM[0].dark], [T.TEAM1_WOOL]:[TEAM[1].color,TEAM[1].dark],
    [T.COAL]:['#555','#333'], [T.IRON]:['#aa8866','#997755'] };
  const HARD = {}; Object.values(T).forEach(t => HARD[t] = t >= T.STONE ? (t === T.BEDROCK ? 2 : 1) : 0);

  const clamp = (v,lo,hi) => Math.min(hi,Math.max(lo,v));
  const rand = (a,b) => a + Math.random() * (b - a);
  const randi = (a,b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // ---------------------------------------------------------------- Textur
  const tex = {};
  function mcg(size, base, detail) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0,0,size,size);
    const d = x.getImageData(0,0,size,size);
    for (let i = 0; i < d.data.length; i += 4) {
      const n = (Math.random()-.5) * detail, px = (i / 4) % size, py = Math.floor(i / 4 / size);
      d.data[i] = clamp(d.data[i]+n,0,255); d.data[i+1] = clamp(d.data[i+1]+n,0,255);
      d.data[i+2] = clamp(d.data[i+2]+n,0,255);
      if (Math.random() < .05) { d.data[i]-=20; d.data[i+1]-=20; d.data[i+2]-=20; }
      if (px === 0 || py === 0 || px === size-1 || py === size-1) { d.data[i+3] = 20; }
    }
    x.putImageData(d,0,0); return c;
  }
  function makeTextures() {
    tex[T.GRASS]=mcg(12,'#6abf4b',35); tex[T.DIRT]=mcg(12,'#8b5e3c',30); tex[T.STONE]=mcg(12,'#888888',40);
    tex[T.COBBLE]=mcg(12,'#6a6a6a',35); tex[T.WOOD]=mcg(12,'#a67c52',25);
    tex[T.LOG]=mcg(12,'#5d4037',30); tex[T.LEAVES]=mcg(12,'#3a7a3a',30);
    tex[T.TEAM0_WOOL]=mcg(12,'#e74c3c',20); tex[T.TEAM1_WOOL]=mcg(12,'#3498db',20);
    tex[T.GLASS]=mcg(12,'#aaddff',10); tex[T.PLANKS]=mcg(12,'#a67c52',20);
    tex[T.BEDROCK]=mcg(12,'#333333',40); tex[T.COAL]=mcg(12,'#555555',35); tex[T.IRON]=mcg(12,'#aa8866',25);
    for (const t in tex) tex[t].style.imageRendering = 'pixelated';
  }

  // ---------------------------------------------------------------- Welt
  const world = new Uint8Array(W * H);
  let worldDirty = true;
  function get(x,y) { if(x<0||x>=W||y<0||y>=H) return 0; return world[y*W+x]; }
  function set(x,y,v) { if(x<0||x>=W||y<0||y>=H) return; world[y*W+x]=v; worldDirty=true; }

  function placeTree(x, ground) {
    const hgt = randi(3,5);
    for (let k=1;k<=hgt;k++) set(x, ground-k, T.LOG);
    const top = ground-hgt;
    for (let dy=-2;dy<=1;dy++) for (let dx=-2;dx<=2;dx++) {
      if (Math.abs(dx)+Math.abs(dy)>3||(dy===-2&&Math.abs(dx)>1)) continue;
      if (!get(x+dx,top+dy)) set(x+dx,top+dy,T.LEAVES);
    }
  }
  function generateTerrain() {
    world.fill(0);
    const amp=rand(-4,12),ph1=rand(0,6),ph2=rand(0,6),hL=randi(27,32),hR=randi(27,32),h=[];
    for (let x=0;x<W;x++) {
      let v=31-amp*Math.exp(-(((x-40)/9)**2))+1.6*Math.sin(x*.21+ph1)+1.1*Math.sin(x*.47+ph2);
      if(x<=18)v=hL;if(x>=61)v=hR;
      if(x>18&&x<25){const t=(x-18)/7;v=hL*(1-t)+v*t;}
      if(x>54&&x<61){const t=(61-x)/7;v=hR*(1-t)+v*t;}
      h[x]=clamp(Math.round(v),16,40);
    }
    for (let x=0;x<W;x++) for(let y=h[x];y<H;y++) {
      let t=y===h[x]?T.GRASS:y<h[x]+3?T.DIRT:T.STONE;
      if(t===T.STONE&&Math.random()<.05)t=T.COAL;
      if(y===H-1||(y===H-2&&Math.random()<.5))t=T.BEDROCK;
      set(x,y,t);
    }
    const trees=[];
    for(let k=randi(1,3),tries=0;k>0&&tries<30;tries++){const x=randi(23,56);if(trees.some(tx=>Math.abs(tx-x)<5))continue;trees.push(x);placeTree(x,h[x]);k--;}
    return {hL,hR};
  }

  const CASTLE=['W.W...........','CCC...........','CGC...........',
    'CCCC.C.2......','CGCCCCCCC...1.','CGCC.K..CCCCCC','CCCC.K..CCGCGC','CGCPPPPPPCCCCC'];
  const players = [{}, {}];
  function buildCastle(owner, x0, ground) {
    const tpl=owner===0?CASTLE:CASTLE.map(r=>[...r].reverse().join('')),y0=ground-tpl.length,p=players[owner];
    p.king=null;p.cannons=[];p.sel=0;p.trail=[];
    tpl.forEach((row,r)=>[...row].forEach((ch,c)=>{
      const x=x0+c,y=y0+r;
      if(ch==='C')set(x,y,T.COBBLE);else if(ch==='G')set(x,y,T.GLASS);else if(ch==='P')set(x,y,T.PLANKS);
      else if(ch==='W')set(x,y,TEAM[owner].wool);
      else if(ch==='K'&&!p.king)p.king={x,y,alive:true,fall:0};
      else if(ch==='1'||ch==='2')p.cannons.push({id:+ch,x,y,angle:45,power:40,alive:true,fall:0});
    }));
    p.cannons.sort((a,b)=>a.id-b.id);
  }

  // ---------------------------------------------------------------- Zustand
  let cur=0,wind=0,state='menu',proj=null,particles=[],banner=null;
  let shake=0,waitT=0,clouds=[],overReason='';
  const holds = new Map();

  function setupRound() {
    const{hL,hR}=generateTerrain();
    buildCastle(0,4,hL); buildCastle(1,W-4-CASTLE[0].length,hR);
    cur=Math.random()<.5?0:1; wind=Math.round(rand(-3,3)*2)/2;
    proj=null;particles=[];banner=null;worldDirty=true;
    clouds=Array.from({length:6},()=>makeCloud(rand(0,CW)));
  }
  function makeCloud(x) {
    const cells=[],w=randi(4,8);
    for(let i=0;i<w;i++){cells.push([i,1]);if(i>0&&i<w-1&&Math.random()<.6)cells.push([i,0]);}
    return{x,y:rand(4,150),cells};
  }
  const activeCannon=()=>players[cur].cannons[players[cur].sel];

  function startGame() { sfx.init(); if(state==='over')setupRound(); overlay.classList.add('hidden'); state='aim'; announceTurn(); }
  function announceTurn() { holds.clear(); whoEl.textContent=`Am Zug: ${TEAM[cur].name}`; whoEl.style.color=TEAM[cur].color; hintEl.textContent=TEAM[cur].keys; showBanner(`${TEAM[cur].name} ist am Zug`); }
  function showBanner(text,t=1.6){banner={text,t,max:t};}
  function step(act,amount){const c=activeCannon();if(!c||!c.alive)return;
    if(act==='up')c.angle=clamp(c.angle+amount,ANGLE_MIN,ANGLE_MAX);
    if(act==='down')c.angle=clamp(c.angle-amount,ANGLE_MIN,ANGLE_MAX);
    if(act==='more')c.power=clamp(c.power+amount,POWER_MIN,POWER_MAX);
    if(act==='less')c.power=clamp(c.power-amount,POWER_MIN,POWER_MAX);}
  function switchCannon(){const p=players[cur];for(let k=1;k<=p.cannons.length;k++){const i=(p.sel+k)%p.cannons.length;if(p.cannons[i].alive){p.sel=i;return;}}}

  function press(act,src){if(state!=='aim')return;if(act==='fire')fire();else if(act==='switch')switchCannon();else{step(act,1);holds.set(src,{act,t0:performance.now()});}}
  const release=src=>holds.delete(src);

  // ---------------------------------------------------------------- Schuss
  function pivot(c){return{x:c.x+.5,y:c.y+.62};}
  function fire(){const c=activeCannon();if(state!=='aim'||!c||!c.alive)return;
    const dir=cur===0?1:-1,a=c.angle*Math.PI/180,pv=pivot(c);
    const x=pv.x+dir*Math.cos(a)*.9,y=pv.y-Math.sin(a)*.9;
    proj={x,y,vx:dir*Math.cos(a)*c.power,vy:-Math.sin(a)*c.power,t:0,src:c};
    players[cur].trail=[];holds.clear();state='flight';sfx.shot();
    for(let i=0;i<10;i++)particles.push({x:x*S,y:y*S,vx:dir*rand(10,80)+rand(-20,20),vy:rand(-60,10),
      life:rand(.4,.9),max:.9,c:pick(['#dddddd','#bbbbbb','#999999']),s:randi(4,7),g:-30});
  }
  function hitEntity(cx,cy){for(const p of players){if(p.king.alive&&p.king.x===cx&&(p.king.y===cy||p.king.y+1===cy))return true;
    for(const c of p.cannons){if(c.alive&&c.x===cx&&c.y===cy&&!(c===proj.src&&proj.t<.2))return true;}}return false;}
  function stepProj(dt){const sub=Math.ceil(dt*240),h=dt/sub;
    for(let i=0;i<sub;i++){proj.vx+=wind*h;proj.vy+=G*h;proj.x+=proj.vx*h;proj.y+=proj.vy*h;proj.t+=h;
      if(proj.x<-3||proj.x>W+3||proj.y>H+2){miss();return;}if(proj.y<0)continue;
      const cx=Math.floor(proj.x),cy=Math.floor(proj.y);
      if(get(cx,cy)||hitEntity(cx,cy)){explode(proj.x,proj.y);return;}}
    const tr=players[cur].trail;tr.push({x:proj.x,y:proj.y});if(tr.length>400)tr.shift();}
  function miss(){proj=null;state='boom';waitT=.7;showBanner('Daneben!',1.2);}
  function debris(x,y,colors,n,speed=1){for(let i=0;i<n;i++)particles.push({x:x*S,y:y*S,vx:rand(-130,130)*speed,vy:rand(-240,-40)*speed,
    life:rand(.5,1.2),max:1.2,c:pick(colors),s:randi(3,5),g:600});}
  function explode(x,y){proj=null;state='boom';waitT=1.3;shake=.35;sfx.boom();
    for(let yy=Math.floor(y-R_BOOM-1);yy<=y+R_BOOM+1;yy++)for(let xx=Math.floor(x-R_BOOM-1);xx<=x+R_BOOM+1;xx++){
      if(yy<0||yy>=H)continue;const t=get(xx,yy);if(!t||t===T.BEDROCK)continue;
      const d=Math.hypot(xx+.5-x,yy+.5-y);
      if(d<R_BOOM*(1-HARD[t]*.5)+Math.random()*.4){set(xx,yy,T.AIR);debris(xx+.5,yy+.5,DEBRIS[t],3);}}
    worldDirty=true;
    for(let i=0;i<34;i++)particles.push({x:x*S,y:y*S,vx:rand(-1,1)*190,vy:rand(-1,1)*190,life:rand(.2,.6),max:.6,
      c:pick(['#fff3b0','#ffb347','#ff6a00','#ffd23f','#888888']),s:randi(4,8),g:-40});
    let msg='Treffer!',prio=0;
    players.forEach((p,i)=>{const k=p.king;
      if(k.alive&&Math.hypot(k.x+.5-x,k.y+1-y)<R_BOOM*.9){k.alive=false;debris(k.x+.5,k.y+1,[TEAM[i].color,TEAM[i].dark,'#f2c230'],24,1.2);
        msg=i===cur?'Autsch! Der eigene K\u00f6nig ist getroffen!':`Der K\u00f6nig von ${TEAM[i].name} ist getroffen!`;prio=2;}
      for(const c of p.cannons){if(c.alive&&Math.hypot(c.x+.5-x,c.y+.5-y)<R_BOOM*.85){c.alive=false;debris(c.x+.5,c.y+.5,['#2b2b2b','#3a3a3a','#5a3d1e'],14);
        if(prio<1){msg=i===cur?'Eigene Kanone zerst\u00f6rt!':`Kanone von ${TEAM[i].name} zerst\u00f6rt!`;prio=1;}}}
    });
    showBanner(msg,prio?2:1.2);
  }
  function settle(dt){let falling=false;for(const p of players){const ents=[p.king,...p.cannons];
    for(const e of ents){if(!e.alive)continue;const below=e===p.king?e.y+2:e.y+1;
      if(get(e.x,below)){e.fall=0;continue;}falling=true;e.fall+=dt;
      while(e.fall>.05&&!get(e.x,(e===p.king?e.y+2:e.y+1))){e.y++;e.fall-=.05;}if(e.y>H)e.alive=false;}}return falling;}
  function endTurn(){const lost=players.map(p=>!p.king.alive||!p.cannons.some(c=>c.alive));
    if(lost[0]||lost[1]){state='over';const why=i=>(!players[i].king.alive?`Der K\u00f6nig von ${TEAM[i].name} ist gefallen.`:`Alle Kanonen von ${TEAM[i].name} sind zerst\u00f6rt.`);
      if(lost[0]&&lost[1])showOver(-1,`${why(0)} ${why(1)}`);else showOver(lost[0]?1:0,why(lost[0]?0:1));return;}
    cur=1-cur;wind=clamp(Math.round((wind+rand(-1.5,1.5))*2)/2,-5,5);
    const p=players[cur];if(!p.cannons[p.sel].alive)switchCannon();state='aim';announceTurn();}

  // ---------------------------------------------------------------- Overlay
  function showMenu(){overlay.innerHTML=`<h1>BALLERBURG</h1><p>3D Block-Edition f\u00fcr 2 Spieler an einer Tastatur</p>
    <div class="keys"><div><b style="color:${TEAM[0].color}">Rot (links)</b><br>W/S Winkel \u00b7 A/D Kraft<br>Q Kanone wechseln<br>Leertaste Feuer</div>
    <div><b style="color:${TEAM[1].color}">Blau (rechts)</b><br>\u2191/\u2193 Winkel \u00b7 \u2190/\u2192 Kraft<br>Shift rechts Kanone wechseln<br>Enter Feuer</div></div>
    <p>Schie\u00dft abwechselnd. Wer den K\u00f6nig des Gegners trifft oder alle seine Kanonen zerst\u00f6rt, gewinnt.
       Der Wind \u00e4ndert sich jede Runde \u2013 die Wolken zeigen ihn an.</p>
    <p>Kurz tippen = 1 Schritt, gedr\u00fcckt halten = schneller.</p><button type="button" id="startBtn">Spiel starten</button>`;
    overlay.classList.remove('hidden');document.getElementById('startBtn').addEventListener('click',startGame);}
  function showOver(winner,reason){overReason=reason;
    const title=winner<0?'Unentschieden!':`<span style="color:${TEAM[winner].color}">${TEAM[winner].name}</span> gewinnt!`;
    overlay.innerHTML=`<h2>${title}</h2><p>${reason}</p><button type="button" id="startBtn">Neue Runde</button>`;
    overlay.classList.remove('hidden');document.getElementById('startBtn').addEventListener('click',startGame);
    whoEl.textContent='';hintEl.textContent='';}

  // ---------------------------------------------------------------- Eingabe
  const KEYS={KeyW:[0,'up'],KeyS:[0,'down'],KeyA:[0,'less'],KeyD:[0,'more'],KeyQ:[0,'switch'],Space:[0,'fire'],
    ArrowUp:[1,'up'],ArrowDown:[1,'down'],ArrowLeft:[1,'less'],ArrowRight:[1,'more'],ShiftRight:[1,'switch'],Enter:[1,'fire'],NumpadEnter:[1,'fire']};
  g.addEventListener('keydown',e=>{if(e.code==='KeyM'){sfx.toggle();return;}if(state==='menu'||state==='over'){if(e.code==='Enter'||e.code==='Space'){e.preventDefault();startGame();}return;}
    const m=KEYS[e.code];if(!m)return;e.preventDefault();if(e.repeat||m[0]!==cur)return;press(m[1],'k'+e.code);});
  g.addEventListener('keyup',e=>release('k'+e.code));
  g.addEventListener('blur',()=>holds.clear());
  document.querySelectorAll('#controls button').forEach(b=>{const act=b.dataset.act,src='b'+act;
    b.addEventListener('pointerdown',e=>{e.preventDefault();press(act,src);});
    for(const ev of['pointerup','pointerleave','pointercancel'])b.addEventListener(ev,()=>release(src));});

  // ---------------------------------------------------------------- Ton
  const sfx = (() => {
    let ac=null,noise=null,muted=false;
    function init(){if(ac)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;ac=new AC();noise=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;}
    function burst(dur,freq,vol){if(!ac||muted)return;const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime;s.buffer=noise;f.type='lowpass';f.frequency.value=freq;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);s.connect(f);f.connect(g);g.connect(ac.destination);s.start(t);s.stop(t+dur);}
    return{init,shot:()=>burst(.25,1800,.5),boom:()=>{burst(.9,450,.9);burst(.25,3000,.3);},toggle(){muted=!muted;showBanner(muted?'Ton aus':'Ton an',1);}};
  })();

  // ---------------------------------------------------------------- DOM
  const canvas = document.getElementById('gameCanvas');
  canvas.width = CW; canvas.height = CH + HUD_H;
  const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
  const wcan = document.createElement('canvas'); wcan.width = CW; wcan.height = CH;
  const wctx = wcan.getContext('2d'); wctx.imageSmoothingEnabled = false;
  const overlay = document.getElementById('overlay');
  // ---------------------------------------------------------------- HUD (rendered by render3d.js)
  const whoEl = {textContent:'',style:{color:''}}; // dummy – HUD is canvas-based in render3d.js
  const hintEl = {textContent:''}; // dummy

  function renderWorld() { wctx.clearRect(0,0,CW,CH); for(let x=0;x<W;x++){let depth=-1;for(let y=0;y<H;y++){const t=world[y*W+x];if(!t){if(depth>0)depth=Math.floor(depth/2);continue;}
    wctx.drawImage(tex[t],x*S,y*S);if(NATURAL.has(t)){depth=depth<0?0:depth+1;const a=Math.min(.5,depth*.035);if(a>0){wctx.fillStyle=`rgba(0,0,0,${a})`;wctx.fillRect(x*S,y*S,S,S);}}}} }

  // ---------------------------------------------------------------- 3D Rendering (delegated)
  function draw(now) {
    if (window._r3d) {
      window._r3d.draw(now, worldDirty);
      worldDirty = false;
    }
  }

  // ---------------------------------------------------------------- Schleife
  function update(dt, now) {
    for(const cl of clouds){cl.x+=wind*6*dt;if(cl.x>CW+20)cl.x=-120;if(cl.x<-120)cl.x=CW+20;}
    for(const p of particles){p.vy+=p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt;}
    particles=particles.filter(p=>p.life>0);shake=Math.max(0,shake-dt);
    if(banner&&(banner.t-=dt)<=0)banner=null;
    if(state==='aim'){for(const hd of holds.values()){if(now-hd.t0>300)step(hd.act,(hd.act==='up'||hd.act==='down'?40:20)*dt);}}
    if(state==='flight'&&proj)stepProj(dt);
    const falling=state==='menu'?false:settle(dt);
    if(state==='boom'){waitT-=dt;if(waitT<=0&&!falling)endTurn();}
  }
  let last=performance.now();
  function frame(now){const dt=Math.min(.05,(now-last)/1000);last=now;update(dt,now);draw(now);g.requestAnimationFrame(frame);}

  makeTextures(); setupRound();
  
  // Initialize 3D renderer before showing menu (showMenu reads DOM elements)
  if (window._r3dInit) { window._r3dInit(canvas); }

  // ---------------------------------------------------------------- External API
  window.__baller = {
   get state(){return state;}, get cur(){return cur;}, get wind(){return wind;}, set wind(v){wind=v;},
   get proj(){return proj;}, get particles(){return particles;}, get world(){return world;},
   players, banner, clouds, shake, canvas, tex,
   get: (x,y) => get(x,y), fire, startGame, step, switchCannon,
   tick: dt => update(dt, performance.now()),
  };

  showMenu();
  g.requestAnimationFrame(frame);
})();

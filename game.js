/* Tommmato Snake — full stable implementation
   - All skills activated with Space
   - Shop prices high (thousands)
   - Creeper bomb slows others for 5s
   - NPC death drops apple (apple value stays 1)
   - Menu big, descriptions, Game Over overlay with Home & Retry
   - Code focuses on stability and performance
*/

// ---- Save & skins ----
const SAVE_KEY = 'tom_full_stable_v1';
let save = { coins:0, owned:['default'], selected:'default', leaderboard:[] };
try{ const s = localStorage.getItem(SAVE_KEY); if(s) save = JSON.parse(s); }catch(e){}

const SKINS = {
  default:{name:'Default', price:0, desc:'No ability'},
  vn:{name:'Cờ Việt Nam', price:1000, desc:'Boost speed 3s'},
  rainbow:{name:'Cầu Vồng', price:5000, desc:'Magnet 5s'},
  creeper:{name:'Minecraft (Creeper)', price:10000, desc:'Place bomb (slow 5s)'},
  curry:{name:'Stephen Curry #30', price:20000, desc:'Triple points 10s'}
};

function saveNow(){ localStorage.setItem(SAVE_KEY, JSON.stringify(save)); updateHud(); }

// ---- Canvas & world ----
const canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
let VW = canvas.width, VH = canvas.height;
const CELL = 18;

let COLS = 80, ROWS = 56, worldW = COLS*CELL, worldH = ROWS*CELL;
let mode = null, running=false, paused=false;
let tickMs = 120, tickId = null;
let apples = [], bombs = [], snakes = [], camera = {x:0,y:0}, score = 0;

// HUD refs
const coinsEl = document.getElementById('coins'), menuCoinsEl = document.getElementById('menuCoins'),
      shopCoinsEl = document.getElementById('shopCoins'), modeLabel = document.getElementById('modeLabel'),
      scoreEl = document.getElementById('score'), skinLabel = document.getElementById('skinLabel'),
      shopGrid = document.getElementById('shopGrid'), menuEl = document.getElementById('menu'),
      shopEl = document.getElementById('shop'), gameOverEl = document.getElementById('gameOver'),
      msgEl = document.getElementById('msg'), gameOverTitle = document.getElementById('gameOverTitle'),
      gameOverScore = document.getElementById('gameOverScore');

// ---- Audio ----
let audioCtx = null;
function ensureAudio(){ if(!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)(); }
function sfx(type){
  if(!audioCtx) return;
  const now = audioCtx.currentTime; const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.connect(g); g.connect(audioCtx.destination);
  switch(type){
    case 'eat': o.type='triangle'; o.frequency.setValueAtTime(880,now); g.gain.setValueAtTime(0.06,now); break;
    case 'coin': o.type='sine'; o.frequency.setValueAtTime(720,now); g.gain.setValueAtTime(0.08,now); break;
    case 'ability': o.type='sawtooth'; o.frequency.setValueAtTime(1100,now); g.gain.setValueAtTime(0.09,now); break;
    case 'boom': o.type='square'; o.frequency.setValueAtTime(120,now); g.gain.setValueAtTime(0.18,now); break;
    case 'click': o.type='square'; o.frequency.setValueAtTime(440,now); g.gain.setValueAtTime(0.06,now); break;
  }
  g.gain.exponentialRampToValueAtTime(0.001, now+0.4);
  o.start(now); o.stop(now+0.45);
}

// ---- HUD update ----
function updateHud(){ coinsEl.textContent = save.coins; if(menuCoinsEl) menuCoinsEl.textContent = save.coins; if(shopCoinsEl) shopCoinsEl.textContent = save.coins; skinLabel.textContent = SKINS[save.selected].name; modeLabel.textContent = mode || '-'; scoreEl.textContent = score; }
updateHud();

// ---- Build shop ----
function buildShop(){
  if(!shopGrid) return;
  shopGrid.innerHTML = '';
  for(const k of Object.keys(SKINS)){
    const meta = SKINS[k];
    const card = document.createElement('div'); card.className='skin-card';
    card.innerHTML = `<div style="height:70px;display:flex;align-items:center;justify-content:center"><canvas data-skin="${k}" width="120" height="70"></canvas></div>
                      <div style="font-weight:800">${meta.name}</div>
                      <div class="small">${meta.desc}</div>
                      <div style="margin-top:8px"><button class="mode-btn" data-buy="${k}">${meta.price>0?('Buy '+meta.price):'Select'}</button></div>`;
    shopGrid.appendChild(card);
  }
  shopGrid.querySelectorAll('button[data-buy]').forEach(btn=>{
    btn.addEventListener('click', ()=>{ const key = btn.getAttribute('data-buy'); buyOrSelect(key); });
  });
  document.querySelectorAll('canvas[data-skin]').forEach(c=>{
    const k = c.dataset.skin; drawPreview(c.getContext('2d'), k, c.width, c.height);
  });
}

function drawPreview(cx, key, w, h){
  cx.clearRect(0,0,w,h); cx.fillStyle='#071426'; cx.fillRect(0,0,w,h);
  const mx = w/2, my = h/2;
  if(key==='default'){ cx.fillStyle='#46d36b'; cx.fillRect(mx-22,my-12,44,24); }
  if(key==='vn'){ cx.fillStyle='#e83b3b'; cx.fillRect(mx-22,my-12,44,24); cx.fillStyle='#ffd400'; cx.font='18px serif'; cx.fillText('★',mx,my+6); }
  if(key==='rainbow'){ const g=cx.createLinearGradient(mx-22,0,mx+22,0); g.addColorStop(0,'#ff3b3b'); g.addColorStop(.4,'#ffd54d'); g.addColorStop(.7,'#7afcff'); g.addColorStop(1,'#b46bff'); cx.fillStyle=g; cx.fillRect(mx-22,my-12,44,24); }
  if(key==='creeper'){ cx.fillStyle='#2c2c2c'; cx.fillRect(mx-22,my-12,44,24); cx.fillStyle='#7fbf72'; cx.fillRect(mx-16,my-6,10,12); cx.fillRect(mx+2,my-6,10,12); }
  if(key==='curry'){ cx.fillStyle='#041226'; cx.fillRect(mx-22,my-12,44,24); cx.fillStyle='#0077cc'; cx.fillRect(mx-22,my-4,44,8); cx.fillStyle='#ffc400'; cx.font='18px serif'; cx.fillText('30',mx,my+6); }
}

function buyOrSelect(key){
  if(save.owned.includes(key)){ save.selected = key; saveNow(); sfx('click'); showMsg('Selected '+SKINS[key].name); return; }
  const price = SKINS[key].price;
  if(save.coins >= price){
    // non-blocking buy flow (no confirm)
    save.coins -= price; save.owned.push(key); save.selected = key; saveNow(); buildShop(); sfx('coin'); showMsg('Purchased '+SKINS[key].name);
  } else {
    showMsg('Không đủ coins');
  }
}

function openShop(){ menuEl.classList.add('hidden'); shopEl.classList.remove('hidden'); buildShop(); updateHud(); }
function closeShop(){ shopEl.classList.add('hidden'); menuEl.classList.remove('hidden'); }

// ---- Menu buttons ----
document.querySelectorAll('.mode-btn[data-mode]').forEach(b=>{
  b.addEventListener('click', ()=>{ const m = b.getAttribute('data-mode'); startMode(m); });
});
document.getElementById('openShopBtn').addEventListener('click', openShop);
document.getElementById('closeShopBtn').addEventListener('click', closeShop);
document.getElementById('resetBtn').addEventListener('click', ()=>{ if(confirm('Reset progress?')){ save={coins:0,owned:['default'],selected:'default',leaderboard:[]}; saveNow(); buildShop(); showMsg('Reset done'); }});

// ---- Start mode ----
function startMode(m){
  mode = m;
  if(mode==='ranked'){ COLS=140; ROWS=100; tickMs=85; } else if(mode==='practice'){ COLS=100; ROWS=80; tickMs=110; } else if(mode==='speed'){ COLS=80; ROWS=56; tickMs=70; } else { COLS=80; ROWS=56; tickMs=120; }
  worldW = COLS*CELL; worldH = ROWS*CELL;
  menuEl.classList.add('hidden'); shopEl.classList.add('hidden'); initGame();
}

// ---- Init game ----
function initGame(){
  try{ ensureAudio(); audioCtx.resume(); }catch(e){}
  apples = []; bombs = []; snakes = []; score=0; running=true; paused=false;
  // spawn modest number of apples for performance
  const appleCount = Math.min(200, Math.max(40, Math.floor(COLS*ROWS/80)));
  for(let i=0;i<appleCount;i++) spawnApple();
  snakes = [];
  if(mode==='practice'){ createSnake('player'); createSnake('npc1','ai'); }
  else if(mode==='ranked'){ createSnake('player'); const npcCount = Math.min(8, Math.floor(COLS/30)); for(let i=0;i<npcCount;i++) createSnake('npc'+i,'ai'); }
  else { createSnake('player'); }
  // reset camera
  camera.x = snakes[0].body[0].x*CELL - VW/2; camera.y = snakes[0].body[0].y*CELL - VH/2;
  if(tickId) clearInterval(tickId); tickId = setInterval(tick, tickMs);
  requestAnimationFrame(render);
  updateHud();
}

// ---- Create snake ----
function createSnake(id, control='player'){
  const cx = Math.floor(COLS/2) + randInt(-8,8), cy = Math.floor(ROWS/2) + randInt(-6,6);
  const body = [];
  for(let i=0;i<8;i++) body.push({x:cx-i,y:cy});
  const s = { id, body, dirX:1, dirY:0, nextDir:null, control, skin: control==='player'? save.selected : (Math.random()<0.5?'creeper':'rainbow'), alive:true, grow:0, score:0, abilityCD:0, abilityEnd:0, slowUntil:0, slowFactor:1, moveTickCounter:0 };
  snakes.push(s); return s;
}

// ---- Spawn apple ----
function spawnApple(){
  for(let tries=0; tries<200; tries++){
    const ax = randInt(2, COLS-3), ay = randInt(2, ROWS-3);
    let ok = true;
    for(const s of snakes) if(s.body.some(p=>p.x===ax && p.y===ay)) ok=false;
    for(const a of apples) if(a.x===ax && a.y===ay) ok=false;
    if(ok){ apples.push({x:ax,y:ay}); return; }
  }
}

// ---- Abilities (Space for player) ----
function canUse(s){ return s.abilityCD <= 0; }
function useAbility(s){
  if(!canUse(s)) { showMsg('Ability cooling'); return; }
  const now = Date.now()/1000; const skin = s.skin;
  if(skin==='vn'){ s.abilityEnd = now + 3; s.abilityCD = 8; s.boostUntil = now + 3; sfx('ability'); showMsg('Boost ON (3s)'); }
  else if(skin==='rainbow'){ s.abilityEnd = now + 5; s.abilityCD = 12; sfx('ability'); showMsg('Magnet ON (5s)'); }
  else if(skin==='creeper'){ const head = s.body[0]; bombs.push({x:head.x, y:head.y, explodeAt: now + 1.4, owner:s.id, slow:5}); s.abilityCD = 12; sfx('ability'); showMsg('Bomb placed'); }
  else if(skin==='curry'){ s.abilityEnd = now + 10; s.abilityCD = 18; sfx('ability'); showMsg('Triple ON (10s)'); }
  else { showMsg('No ability'); }
}

// ---- Tick (main logic) ----
function tick(){
  if(!running || paused) return;
  // AI decisions
  for(const s of snakes) if(s.alive && s.control==='ai') aiDecide(s);

  for(const s of snakes){
    if(!s.alive) continue;
    // update slowFactor per snake
    s.slowFactor = (s.slowUntil && Date.now()/1000 < s.slowUntil) ? 2 : 1;
    s.moveTickCounter = (s.moveTickCounter || 0) + 1;
    if(s.moveTickCounter % s.slowFactor !== 0) continue; // skip movement when slowed (simple deterministic approach)

    if(s.nextDir){ const nd = s.nextDir; if(!(nd.x === -s.dirX && nd.y === -s.dirY)){ s.dirX = nd.x; s.dirY = nd.y; } s.nextDir = null; }
    const head = {x: s.body[0].x + s.dirX, y: s.body[0].y + s.dirY};
    if(mode==='zen'){ head.x = (head.x + COLS) % COLS; head.y = (head.y + ROWS) % ROWS; }
    else { if(head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS){ s.alive = false; continue; } }
    // collision with bodies
    let hit = false;
    for(const other of snakes){
      if(!other.alive) continue;
      for(const seg of other.body){ if(seg.x === head.x && seg.y === head.y){ hit = true; break; } }
      if(hit) break;
    }
    if(hit){
      // if AI hits player -> AI dies and drops apple (as requested)
      if(s.control === 'ai'){
        apples.push({x: head.x, y: head.y});
        s.alive = false;
        continue;
      } else {
        s.alive = false;
        continue;
      }
    }
    s.body.unshift(head);
    // apple consumption
    const aiIdx = apples.findIndex(a=>a.x === head.x && a.y === head.y);
    if(aiIdx >= 0){
      let coinVal = 1;
      if(s.skin === 'curry' && s.abilityEnd && Date.now()/1000 < s.abilityEnd) coinVal = 3;
      if(s.control === 'player'){ save.coins += coinVal; saveNow(); sfx('coin'); }
      s.score += 1;
      apples.splice(aiIdx, 1);
      if(Math.random() < 0.10) spawnApple();
      s.grow += 2;
      sfx('eat');
    }
    if(s.grow > 0) s.grow--; else s.body.pop();
    if(s.abilityCD > 0) s.abilityCD -= tickMs/1000;
    if(s.abilityEnd && Date.now()/1000 > s.abilityEnd) s.abilityEnd = 0;
  }

  // bombs explode
  const now = Date.now()/1000;
  for(let i=bombs.length-1;i>=0;i--){
    const b = bombs[i];
    if(now >= b.explodeAt){
      // remove apples in radius (visual effect)
      for(let j=apples.length-1;j>=0;j--){
        const a = apples[j];
        if(Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2) apples.splice(j,1);
      }
      // apply slow to snakes in radius
      for(const s of snakes){
        if(s.id === b.owner) continue;
        if(Math.abs(s.body[0].x - b.x) <= 2 && Math.abs(s.body[0].y - b.y) <= 2){
          s.slowUntil = Date.now()/1000 + b.slow;
        }
      }
      bombs.splice(i,1);
      sfx('boom');
    }
  }

  // magnet ability: pull apples toward snake head
  for(const s of snakes){
    if(s.skin === 'rainbow' && s.abilityEnd && Date.now()/1000 < s.abilityEnd){
      const head = s.body[0];
      for(const a of apples){
        const dx = head.x - a.x, dy = head.y - a.y;
        if(Math.abs(dx) <= 6 && Math.abs(dy) <= 6){
          a.x += Math.sign(dx);
          a.y += Math.sign(dy);
        }
      }
    }
  }

  // camera follow
  if(snakes.length > 0){
    camera.x = snakes[0].body[0].x * CELL - VW/2;
    camera.y = snakes[0].body[0].y * CELL - VH/2;
    camera.x = clamp(camera.x, 0, worldW - VW);
    camera.y = clamp(camera.y, 0, worldH - VH);
  }

  // check game end
  const playerAlive = snakes.some(s => s.control === 'player' && s.alive);
  if(!playerAlive && mode !== 'zen'){ endGame(); }

  score = snakes[0] ? (snakes[0].score || 0) : 0;
  updateHud();
}

// ---- AI (simple greedy) ----
function aiDecide(s){
  if(Math.random() < 0.15){ const alts=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}].filter(t=>!(t.x===-s.dirX && t.y===-s.dirY)); s.nextDir = alts[Math.floor(Math.random()*alts.length)]; return; }
  if(apples.length === 0) return;
  let best = null, bestD = 1e9;
  for(const a of apples){ const d = Math.abs(a.x - s.body[0].x) + Math.abs(a.y - s.body[0].y); if(d < bestD){ bestD = d; best = a; } }
  if(!best) return;
  const dx = best.x - s.body[0].x, dy = best.y - s.body[0].y;
  const tries = Math.abs(dx) > Math.abs(dy) ? [{x:Math.sign(dx),y:0},{x:0,y:Math.sign(dy)}] : [{x:0,y:Math.sign(dy)},{x:Math.sign(dx),y:0}];
  for(const t of tries){
    if(t.x === 0 && t.y === 0) continue;
    if(t.x === -s.dirX && t.y === -s.dirY) continue;
    let nx = s.body[0].x + t.x, ny = s.body[0].y + t.y;
    if(mode === 'zen'){ nx = (nx + COLS) % COLS; ny = (ny + ROWS) % ROWS; }
    if(nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
    let blocked = false;
    for(const other of snakes) for(const seg of other.body) if(seg.x === nx && seg.y === ny){ blocked = true; break; }
    if(!blocked){ s.nextDir = t; return; }
  }
  const alts=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}].filter(t=>!(t.x===-s.dirX && t.y===-s.dirY));
  s.nextDir = alts[Math.floor(Math.random()*alts.length)];
}

// ---- End game / overlays ----
function endGame(){
  running = false; clearInterval(tickId);
  gameOverEl.classList.remove('hidden');
  gameOverTitle.textContent = 'Game Over';
  gameOverScore.textContent = 'Score: ' + score;
  saveNow();
}

document.getElementById('retryBtn').addEventListener('click', ()=>{ gameOverEl.classList.add('hidden'); initGame(); });
document.getElementById('homeBtn').addEventListener('click', ()=>{ gameOverEl.classList.add('hidden'); menuEl.classList.remove('hidden'); });

// ---- Render ----
let flash = 0;
function render(){
  ctx.clearRect(0,0,VW,VH);
  drawGrid();
  for(const a of apples) drawApple(a);
  for(const b of bombs) drawBomb(b);
  for(const s of snakes) drawSnake(s);
  if(flash > 0){ ctx.fillStyle = `rgba(255,220,120,${flash})`; ctx.fillRect(0,0,VW,VH); flash -= 0.06; }
  if(running) requestAnimationFrame(render);
}

function drawGrid(){
  ctx.fillStyle = '#08182b'; ctx.fillRect(0,0,VW,VH);
  const startCol = Math.floor(camera.x / CELL), startRow = Math.floor(camera.y / CELL);
  const cols = Math.ceil(VW / CELL) + 2, rows = Math.ceil(VH / CELL) + 2;
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const wx = (startCol + c) * CELL, wy = (startRow + r) * CELL;
      const sx = Math.round(wx - camera.x), sy = Math.round(wy - camera.y);
      const shade = ((startCol + c) + (startRow + r)) % 2 ? 0.04 : 0.02;
      ctx.fillStyle = `rgba(255,255,255,${shade})`; ctx.fillRect(sx+1,sy+1,CELL-2,CELL-2);
      ctx.strokeStyle = 'rgba(0,0,0,0.06)'; ctx.strokeRect(sx+1,sy+1,CELL-2,CELL-2);
    }
  }
}

function drawApple(a){
  const sx = a.x*CELL - camera.x, sy = a.y*CELL - camera.y;
  ctx.save(); ctx.translate(sx+CELL/2, sy+CELL/2);
  ctx.beginPath(); ctx.fillStyle = '#ff4d4d'; ctx.ellipse(0,0,CELL*0.36,CELL*0.36,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle = '#3b2b12'; ctx.fillRect(-2, -CELL*0.5+6, 4, 8); ctx.restore();
}

function drawBomb(b){
  const sx = b.x*CELL - camera.x, sy = b.y*CELL - camera.y;
  ctx.fillStyle = '#222'; ctx.fillRect(sx+4, sy+4, CELL-8, CELL-8);
  ctx.fillStyle = '#ffd700'; ctx.fillRect(sx + CELL/2 - 4, sy + 4, 8, 8);
}

function drawSnake(s){
  for(let i=s.body.length-1;i>=0;i--){ const seg = s.body[i]; const sx = seg.x*CELL - camera.x, sy = seg.y*CELL - camera.y; drawSegment(s,i,sx,sy,CELL,CELL); }
  const head = s.body[0]; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(head.x*CELL - camera.x + CELL*0.65, head.y*CELL - camera.y + CELL*0.35, 3,0,Math.PI*2); ctx.fill();
}

function drawSegment(s, idx, sx, sy, w, h){
  const skin = s.skin || save.selected;
  ctx.save();
  if(skin === 'default'){ ctx.fillStyle = s.control === 'ai' ? '#ff7b7b' : '#46d36b'; roundFill(sx+2,sy+2,w-4,h-4,4); }
  else if(skin === 'vn'){ ctx.fillStyle = '#e83b3b'; roundFill(sx+1,sy+1,w-2,h-2,3); if(idx===0){ ctx.fillStyle='#ffd400'; ctx.font='14px serif'; ctx.fillText('★', sx + w/2 - 6, sy + h/2 + 6); } }
  else if(skin === 'rainbow'){ const t = Date.now()*0.002 + idx*0.18; const g = ctx.createLinearGradient(sx,sy,sx+w,sy+h); g.addColorStop(0,`hsl(${(t*40)%360} 80% 60%)`); g.addColorStop(1,`hsl(${(t*40+120)%360} 70% 50%)`); ctx.fillStyle = g; roundFill(sx+1,sy+1,w-2,h-2,3); }
  else if(skin === 'creeper'){ ctx.fillStyle='#2c2c2c'; roundFill(sx+1,sy+1,w-2,h-2,3); ctx.fillStyle='#7fbf72'; ctx.fillRect(sx+3,sy+3,Math.floor(w/3),Math.floor(h/2)); }
  else if(skin === 'curry'){ ctx.fillStyle='#041226'; roundFill(sx+1,sy+1,w-2,h-2,3); ctx.fillStyle='#0077cc'; ctx.fillRect(sx+Math.floor(w*0.14), sy+Math.floor(h*0.38), Math.floor(w*0.72), Math.floor(h*0.2)); if(idx===0){ ctx.fillStyle='#fff'; ctx.font='12px serif'; ctx.fillText('30', sx + w/2 - 8, sy + h/2 + 6); } }
  ctx.restore();
}

function roundFill(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); ctx.fill(); }

// ---- Input ----
window.addEventListener('keydown', e=>{
  if(e.key === 'Escape'){ if(running){ if(confirm('Return to menu?')){ running=false; clearInterval(tickId); menuEl.classList.remove('hidden'); } } else { menuEl.classList.remove('hidden'); } return; }
  if(e.key.toLowerCase() === 'p'){ paused = !paused; showMsg(paused? 'Paused':'Resumed'); return; }
  if(!running) return;
  const p = snakes[0];
  if(p && p.control === 'player'){
    if(e.key === 'ArrowLeft') p.nextDir = {x:-1,y:0};
    if(e.key === 'ArrowRight') p.nextDir = {x:1,y:0};
    if(e.key === 'ArrowUp') p.nextDir = {x:0,y:-1};
    if(e.key === 'ArrowDown') p.nextDir = {x:0,y:1};
    if(e.code === 'Space') useAbility(p); // all skills via Space
  }
});

// ---- Helpers ----
function randInt(a,b){ return Math.floor(Math.random()*(b-a+1))+a; }
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function showMsg(t, ms=1400){ if(!msgEl) return; msgEl.textContent = t; msgEl.style.display = 'block'; clearTimeout(msgEl._t); msgEl._t = setTimeout(()=>msgEl.style.display='none', ms); }

// ---- Utilities ----
function renderLeaderboard(){ /* left minimal for stability */ }

// Expose debug
window.TS = { save, saveNow, buildShop, openShop };

// ---- Resize ----
window.addEventListener('resize', ()=>{ VW = canvas.width; VH = canvas.height; });

// ---- Start HUD ----
updateHud();

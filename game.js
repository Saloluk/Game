// Svjetlonoša: vodi svjetlo prstom, skupljaj iskre, izbjegavaj krhotine tame.
const GAME_VERSION = "0.1.0";

const UPGRADES = {
  magnet: { name: "Magnet", desc: "Iskre te privlače iz daljine.", max: 5, base: 15 },
  shield: { name: "Štit", desc: "Preživi udarac krhotine (po igri).", max: 3, base: 40 },
  slowmo: { name: "Mirna noć", desc: "Krhotine sporije ubrzavaju.", max: 5, base: 25 },
};
const upgradeCost = (key, lvl) => Math.round(UPGRADES[key].base * Math.pow(1.8, lvl));

const $ = (id) => document.getElementById(id);
const canvas = $("game");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 3);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener("resize", resize);
resize();

// ---------- zvuk ----------
let audio = null;
function beep(freq, dur = 0.08, type = "sine", vol = 0.15) {
  if (!Save.data.settings.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  } catch (e) {}
}
function buzz(ms) {
  if (Save.data.settings.vibration && navigator.vibrate) navigator.vibrate(ms);
}

// ---------- stanje igre ----------
const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random() * 1.6 + 0.3, v: Math.random() * 0.4 + 0.1 }));
let state = "menu";
let run = null;

function newRun() {
  const u = Save.data.upgrades;
  return {
    t: 0, score: 0, sparks: 0,
    shields: u.shield,
    magnet: u.magnet * 28,
    ramp: 1 - u.slowmo * 0.1,
    player: { x: W / 2, y: H * 0.75, r: 14, inv: 0 },
    items: [], particles: [],
    spawnSpark: 0, spawnShard: 0.8,
  };
}

// ---------- kontrole: relativno povlačenje prstom ----------
let touch = null;
canvas.addEventListener("pointerdown", (e) => {
  if (state !== "play") return;
  touch = { id: e.pointerId, lx: e.clientX, ly: e.clientY };
});
canvas.addEventListener("pointermove", (e) => {
  if (!touch || e.pointerId !== touch.id || state !== "play") return;
  const p = run.player;
  p.x = Math.max(p.r, Math.min(W - p.r, p.x + (e.clientX - touch.lx) * 1.3));
  p.y = Math.max(p.r + 60, Math.min(H - p.r - 10, p.y + (e.clientY - touch.ly) * 1.3));
  touch.lx = e.clientX; touch.ly = e.clientY;
});
const endTouch = (e) => { if (touch && e.pointerId === touch.id) touch = null; };
canvas.addEventListener("pointerup", endTouch);
canvas.addEventListener("pointercancel", endTouch);
document.addEventListener("touchmove", (e) => { if (state === "play") e.preventDefault(); }, { passive: false });

// ---------- logika ----------
function speedAt(t, ramp) { return 160 + t * 7 * ramp; }

function update(dt) {
  for (const s of stars) { s.y += s.v * dt * (state === "play" ? 0.25 : 0.05); if (s.y > 1) { s.y = 0; s.x = Math.random(); } }
  if (state !== "play") return;
  const r = run, p = r.player;
  r.t += dt;
  r.score += dt * 10;
  if (p.inv > 0) p.inv -= dt;
  const sp = speedAt(r.t, r.ramp);

  r.spawnSpark -= dt;
  if (r.spawnSpark <= 0) {
    r.items.push({ kind: "spark", x: 20 + Math.random() * (W - 40), y: -20, r: 9, vy: sp * 0.8, a: 0 });
    r.spawnSpark = 0.45 + Math.random() * 0.5;
  }
  r.spawnShard -= dt;
  if (r.spawnShard <= 0) {
    const size = 14 + Math.random() * 18;
    r.items.push({ kind: "shard", x: size + Math.random() * (W - size * 2), y: -40, r: size, vy: sp * (0.9 + Math.random() * 0.4), vx: (Math.random() - 0.5) * 40, a: Math.random() * 6, va: (Math.random() - 0.5) * 3 });
    r.spawnShard = Math.max(0.22, 1.0 - r.t * 0.012 * r.ramp) * (0.6 + Math.random() * 0.6);
  }

  for (const it of r.items) {
    if (it.kind === "spark" && r.magnet > 0) {
      const dx = p.x - it.x, dy = p.y - it.y, d = Math.hypot(dx, dy);
      if (d < r.magnet + 30) { it.x += (dx / d) * 260 * dt; it.y += (dy / d) * 260 * dt; }
    }
    it.y += it.vy * dt;
    if (it.vx) it.x += it.vx * dt;
    if (it.va) it.a += it.va * dt; else it.a += dt * 4;
    const hit = Math.hypot(p.x - it.x, p.y - it.y) < p.r + it.r * (it.kind === "shard" ? 0.7 : 1);
    if (hit && !it.dead) {
      if (it.kind === "spark") {
        it.dead = true; r.sparks += 1; r.score += 5;
        burst(it.x, it.y, "#ffd36b", 8); beep(880 + Math.random() * 200, 0.06, "triangle", 0.1);
      } else if (p.inv <= 0) {
        if (r.shields > 0) {
          r.shields -= 1; p.inv = 1.2; it.dead = true;
          burst(it.x, it.y, "#8fe3ff", 18); beep(300, 0.2, "square", 0.08); buzz(60);
        } else {
          burst(p.x, p.y, "#ffb547", 40); beep(140, 0.4, "sawtooth", 0.12); buzz(200);
          return gameOver();
        }
      }
    }
  }
  r.items = r.items.filter((it) => !it.dead && it.y < H + 60);

  for (const q of r.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
  r.particles = r.particles.filter((q) => q.life > 0);

  $("hudScore").textContent = Math.floor(r.score);
  $("hudSparks").textContent = r.sparks;
  $("hudShield").textContent = "◆".repeat(r.shields);
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 160;
    run.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 + Math.random() * 0.4, color });
  }
}

// ---------- crtanje ----------
function draw() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0b0f2a"); g.addColorStop(1, "#1d1446");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  for (const s of stars) { ctx.globalAlpha = 0.3 + s.s * 0.3; ctx.fillRect(s.x * W, s.y * H, s.s, s.s); }
  ctx.globalAlpha = 1;
  if (!run) return;
  const p = run.player;

  for (const it of run.items) {
    ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.a);
    if (it.kind === "spark") {
      ctx.shadowColor = "#ffd36b"; ctx.shadowBlur = 14; ctx.fillStyle = "#ffe9a8";
      star4(it.r);
    } else {
      ctx.fillStyle = "#3a1858"; ctx.strokeStyle = "#a04cff"; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -it.r); ctx.lineTo(it.r * 0.8, -it.r * 0.1); ctx.lineTo(it.r * 0.3, it.r);
      ctx.lineTo(-it.r * 0.7, it.r * 0.5); ctx.lineTo(-it.r * 0.8, -it.r * 0.4); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  for (const q of run.particles) {
    ctx.globalAlpha = Math.max(0, q.life * 1.5); ctx.fillStyle = q.color;
    ctx.fillRect(q.x - 2, q.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  if (state === "play" && run.t < 3) {
    ctx.globalAlpha = Math.min(1, 3 - run.t);
    ctx.fillStyle = "#f3f0ff"; ctx.font = "600 18px -apple-system, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("Povuci prstom bilo gdje po ekranu", W / 2, H * 0.75 + 60);
    ctx.globalAlpha = 1;
  }

  if (state === "play" || state === "over") {
    const blink = p.inv > 0 && Math.floor(p.inv * 10) % 2 === 0;
    if (!blink && state === "play") {
      const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r * 4);
      glow.addColorStop(0, "#fff6c8"); glow.addColorStop(0.25, "#ffb547aa"); glow.addColorStop(1, "#ffb54700");
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fffbe8"; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.6, 0, Math.PI * 2); ctx.fill();
      if (run.shields > 0) {
        ctx.strokeStyle = "#8fe3ff88"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
}
function star4(r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, rr = i % 2 === 0 ? r : r * 0.35;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); draw();
  requestAnimationFrame(loop);
}

// ---------- ekrani ----------
const screens = ["menu", "shop", "settings", "over"];
function show(name) {
  for (const s of screens) $(s).classList.toggle("hidden", s !== name);
  $("hud").classList.toggle("hidden", name !== null);
}

function refreshMenu() {
  $("menuBest").textContent = Save.data.bestScore;
  $("menuSparks").textContent = Save.data.sparks;
}

function startGame() {
  run = newRun(); state = "play"; touch = null; show(null);
  beep(520, 0.1, "triangle");
}

function gameOver() {
  state = "over";
  const score = Math.floor(run.score);
  const d = Save.data;
  const record = score > d.bestScore;
  d.bestScore = Math.max(d.bestScore, score);
  d.sparks += run.sparks;
  d.totalRuns += 1;
  Save.persist();
  $("overScore").textContent = score;
  $("overSparks").textContent = "+" + run.sparks;
  $("overRecord").classList.toggle("hidden", !record);
  setTimeout(() => show("over"), 500);
}

function renderShop() {
  $("shopSparks").textContent = Save.data.sparks;
  const list = $("shopList"); list.innerHTML = "";
  for (const key of Object.keys(UPGRADES)) {
    const u = UPGRADES[key], lvl = Save.data.upgrades[key] || 0;
    const el = document.createElement("div"); el.className = "item";
    const maxed = lvl >= u.max, cost = upgradeCost(key, lvl);
    el.innerHTML = `<div class="info"><div class="name">${u.name}</div><div class="desc">${u.desc}</div><div class="lvl">Razina ${lvl}/${u.max}</div></div>`;
    const b = document.createElement("button");
    b.textContent = maxed ? "Max" : `✦ ${cost}`;
    b.disabled = maxed || Save.data.sparks < cost;
    b.onclick = () => {
      if (Save.data.sparks < cost || maxed) return;
      Save.data.sparks -= cost; Save.data.upgrades[key] = lvl + 1; Save.persist();
      beep(660, 0.12, "triangle"); renderShop();
    };
    el.appendChild(b); list.appendChild(el);
  }
}

$("btnPlay").onclick = startGame;
$("btnAgain").onclick = startGame;
$("btnMenu").onclick = () => { state = "menu"; run = null; refreshMenu(); show("menu"); };
$("btnShop").onclick = () => { renderShop(); show("shop"); };
$("btnSettings").onclick = () => {
  $("optSound").checked = Save.data.settings.sound;
  $("optVibration").checked = Save.data.settings.vibration;
  $("settingsMsg").textContent = ""; show("settings");
};
for (const b of document.querySelectorAll(".back")) b.onclick = () => { refreshMenu(); show("menu"); };
$("optSound").onchange = (e) => { Save.data.settings.sound = e.target.checked; Save.persist(); };
$("optVibration").onchange = (e) => { Save.data.settings.vibration = e.target.checked; Save.persist(); };
$("btnExport").onclick = async () => {
  const code = Save.exportCode();
  try { await navigator.clipboard.writeText(code); $("settingsMsg").textContent = "Kod je kopiran. Spremi ga u Bilješke."; }
  catch (e) { prompt("Kopiraj ovaj kod:", code); }
};
$("btnImport").onclick = () => {
  const code = prompt("Zalijepi kod napretka:");
  if (!code) return;
  try { Save.importCode(code); $("settingsMsg").textContent = "Napredak je učitan."; }
  catch (e) { $("settingsMsg").textContent = "Kod nije ispravan, ništa nije promijenjeno."; }
};

// Pauza kad se aplikacija skloni: igra završi sigurno, napredak se sprema.
document.addEventListener("visibilitychange", () => { if (document.hidden) Save.persist(); });

// ---------- pokretanje ----------
Save.load();
$("version").textContent = GAME_VERSION;
const standalone = window.navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
if (!standalone && /iPhone|iPad|iPod/.test(navigator.userAgent)) $("installHint").classList.remove("hidden");
refreshMenu(); show("menu");
requestAnimationFrame(loop);

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

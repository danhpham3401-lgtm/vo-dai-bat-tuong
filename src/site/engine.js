// Luật chiến đấu: chạy cố định 60 khung/giây, không phụ thuộc hình ảnh.
// Trang game và công cụ cân bằng dùng chung file này.
import { CHARS } from './chars.js';
export const I = { L: 1, R: 2, U: 4, D: 8, A: 16, B: 32, S: 64, T: 128, X: 256, DASH: 512, G: 1024, F: 2048 };
export const PARRY = 7, PUSH_COST = 250, GC_COST = 500, FORM_TIME = 660, FORM_X = 300; // cửa sổ parry (khung), giá đẩy lùi, giá phản đòn
const BTN = I.A | I.B | I.S | I.T | I.X | I.DASH | I.F;
export const WALL = 6.6, HALF = .42, ROUND = 60 * 60, METER = 1000;
const G = .0098, JUMP = .195, TIER = { a: 1, da: 1, b: 2, db: 2, fb: 2, s1: 3, s2: 3, s3: 3, s4: 3, x: 4, tf: 4 }, ATIER = { ja: 1, jb: 2, as: 3 };
export const movesOf = f => f.form ? f.ch.moves2 : f.ch.moves;
const powOf = f => f.ch.pow * (f.form ? f.ch.fpow : 1), gain = (f, v) => { if (!f.form) f.meter = Math.min(METER, f.meter + v); };
const canX = f => f.meter >= (f.form ? FORM_X : METER);
export const total = m => m.su + ((m.hits || m.shots || 1) - 1) * (m.gap || 0) + m.ac + m.re;
const lastActive = m => m.su + ((m.hits || m.shots || 1) - 1) * (m.gap || 0) + m.ac;

export function mkFighter(c, side, meter = 0) {
  const ch = CHARS[c];
  return { c, ch, side, x: side ? 1.8 : -1.8, y: 0, vx: 0, vy: 0, kv: 0, dir: side ? -1 : 1, hp: ch.hp, max: ch.hp, meter,
    st: 'idle', t: 0, mv: null, m: null, uid: 0, hitN: 0, contact: 0, ct: 0, stun: 0, combo: 0, cdmg: 0, jug: 0, inv: 0, armor: 0, lights: 0,
    prev: 0, rb: [0, 0, 0, 0, 0, 0, 0, 0], ri: [0, 0, 0, 0, 0, 0, 0, 0], ra: [0, 0, 0, 0, 0, 0, 0, 0], rr: [0, 0, 0, 0, 0, 0, 0, 0], rh: 0, rt: 0, hist: [], tap: 0, tapDir: 0, crouch: false, motion: false, grabbed: null, tb: 99, land: 0, gp: 99, gl: 99, stag: false, form: 0, aj: 1, hk: 0, dk: 0, wk: 0, wt: 99, rd: 0, dg: 0, dcd: 0, dhit: 0, asn: 0, ub: 9, on: 0, armored: false };
}
export function mkGame(c1, c2, m1 = 0, m2 = 0) {
  return { f: [mkFighter(c1, 0, m1), mkFighter(c2, 1, m2)], p: [], time: ROUND, stop: 0, over: null, ev: [], n: 0, freeze: 0, dummy: false };
}
// ---------- Máy trạng thái (FSM) ----------
// Mỗi lúc một đấu sĩ ở đúng một trạng thái; luật chỉ hỏi cờ của trạng thái, không liệt kê tên rải rác.
// free: nhận lệnh, hurt: có thể trúng đòn, thr: có thể bị vật, push: có khung đẩy, pull: có thể bị hút
const FL = (free, hurt, thr, push, pull) => ({ free, hurt, thr, push, pull });
export const STATES = {
  idle: FL(1, 1, 1, 1, 1), fwd: FL(1, 1, 1, 1, 1), back: FL(1, 1, 1, 1, 1), crouch: FL(1, 1, 1, 1, 1), guard: FL(1, 1, 1, 1, 1),
  dash: FL(0, 1, 1, 1, 1), bdash: FL(0, 1, 1, 1, 1), adash: FL(0, 1, 1, 1, 1), prejump: FL(0, 1, 0, 1, 1), jump: FL(0, 1, 1, 1, 1), land: FL(0, 1, 1, 1, 1),
  move: FL(0, 1, 1, 1, 1), block: FL(0, 1, 0, 1, 1), hit: FL(0, 1, 0, 1, 1), air: FL(0, 1, 0, 1, 1), thrown: FL(0, 0, 0, 0, 0),
  down: FL(0, 0, 0, 0, 0), getup: FL(0, 0, 0, 1, 0), kip: FL(0, 1, 1, 1, 0), roll: FL(0, 1, 1, 0, 0),
};
const is = (f, k) => STATES[f.st][k];
export const isFree = f => !!is(f, 'free');

// ---------- Bộ đệm phím (ring buffer) ----------
// Giữ 8 lần bấm gần nhất theo đúng thứ tự, mỗi lần kèm hướng đang giữ. Tuổi chỉ tăng khi game không khựng,
// nên bấm trong lúc hitstop không bị mất và J rồi K không bị gộp thành một.
export const BUFFER = 8; const RING = 8;
const slot = (f, i) => (f.rh - 1 - i + RING * 2) % RING; // i = 0 là lần bấm mới nhất
function push(f, b, held) {
  const last = slot(f, 0); if (f.rb[last] && f.rt - f.rr[last] <= 2 && f.ra[last] <= 2) { f.rb[last] |= b; f.ri[last] |= held; return; } // cùng lúc = trong 2 khung
  f.rb[f.rh] = b; f.ri[f.rh] = held; f.ra[f.rh] = 0; f.rr[f.rh] = f.rt; f.rh = (f.rh + 1) % RING;
}
const live = (f, i) => f.rb[i] && f.ra[i] < BUFFER;
const has = (f, bit) => { for (let i = 0; i < RING; i++) if (live(f, i) && f.rb[i] & bit) return true; return false; };
const heldAt = (f, bit) => { for (let i = 0; i < RING; i++) { const j = slot(f, i); if (live(f, j) && f.rb[j] & bit) return f.ri[j]; } return 0; };
const wipe = f => { f.rb.fill(0); };
export const tapFor = (f, b, held = b) => push(f, b, held); // dùng cho kiểm thử
// chọn lệnh hợp lệ: ưu tiên siêu chiêu, biến hình, vật; còn lại lần bấm cũ trước để giữ đúng thứ tự combo
function take(f, name, ok) {
  for (let pass = 0; pass < 2; pass++) for (let i = RING - 1; i >= 0; i--) {
    const j = slot(f, i); if (!live(f, j)) continue; if (!pass && !(f.rb[j] & (I.X | I.F | I.T))) continue;
    const k = name(f.rb[j], f.ri[j]); if (!k || !ok(k)) continue;
    for (let q = i; q < RING; q++) f.rb[slot(f, q)] = 0; return k;
  }
  return null;
}
const grounded = f => f.y <= 0;
const clampX = x => Math.max(-WALL, Math.min(WALL, x));

function start(g, f, k) {
  if (k === 'tf') { f.form = 1; f.meter = METER; g.freeze = 44; g.ev.push({ e: 'form', f: f.side }); }
  const m = movesOf(f)[k]; f.on = 0;
  if (k === 'gc') { f.meter -= GC_COST; g.ev.push({ e: 'gc', f: f.side }); }
  if (k === 'x') { f.meter = 0; g.freeze = f.form ? 40 : 26; g.ev.push({ e: 'super', f: f.side }); }
  else if (k[0] === 's') gain(f, 12);
  f.lights = TIER[k] === 1 && f.st === 'move' ? f.lights + 1 : TIER[k] === 1 ? 1 : f.lights;
  if (f.y <= 0) { const o = g.f[1 - f.side]; f.dir = o.x >= f.x ? 1 : -1; }
  f.dg = 0; f.st = 'move'; f.mv = k; // ra đòn thì hết né
   f.m = m; f.t = 0; f.hitN = 0; f.contact = 0; f.ct = 0; f.uid++; f.grabbed = null; if (k === 'as') f.asn = 1; // mỗi lần nhảy chỉ một chiêu trên không
  f.crouch = !!m.crouch; f.armor = 0; if (!m.air) f.vx = 0;
  g.ev.push({ e: 'move', f: f.side, k });
}
const busyProj = (g, f, k) => { const m = movesOf(f)[k]; if (m.drink && f.dk >= 3) return true; // mỗi hiệp uống tối đa ba lần
  return m.proj && !m.sup && g.p.some(p => p.o === f.side && p.k === k); };
export function canCancel(g, f, k) {
  if (f.st !== 'move' || !f.contact || f.t - f.ct > 14 || f.mv === 't') return false;
  if (f.m.air) return f.y > .15 && ATIER[k] > ATIER[f.mv] && !busyProj(g, f, k);
  if (f.y > 0 && !(f.contact === 1 && (k === 'x' || k === 'tf') && f.y < 1)) return false;
  const a = TIER[f.mv], b = TIER[k]; if (!a || !b) return false;
  if (k === 'x' && !canX(f) || k === 'tf' && (f.form || f.meter < METER)) return false;
  if (a === 1 && b === 1) return f.lights < 3 && f.t > f.m.su + f.m.ac;
  if (b <= a || busyProj(g, f, k)) return false;
  if (a === 3) return f.contact === 1 && f.hitN >= (f.m.hits || 1);
  return true;
}
function wanted(f, b, bin) {             // một lần bấm → tên đòn
  const fw = f.dir > 0 ? I.R : I.L, bk = f.dir > 0 ? I.L : I.R;
  if (b & I.F && !f.form && f.meter >= METER) return 'tf';
  if (b & I.X && canX(f)) return 'x';
  if (b & I.T || (b & I.A && b & I.B)) return 't';
  if (b & I.S) return bin & I.U ? 's4' : bin & I.D ? 's3' : bin & (fw | bk) ? 's2' : 's1';
  if (f.motion && b & (I.A | I.B)) {
    const h = f.hist.map(v => f.dir > 0 ? v : { 1: 3, 3: 1, 4: 6, 6: 4, 7: 9, 9: 7 }[v] || v), seq = (...s) => { let i = 0; for (const v of h) if (v === s[i]) i++; return i >= s.length; };
    if (seq(6, 2, 3) && h[h.length - 1] === 3) return 's3';
    if (seq(2, 3, 6)) return 's1'; if (seq(2, 1, 4)) return 's2';
  }
  if (b & I.B) return bin & I.D ? 'db' : bin & fw ? 'fb' : 'b';
  if (b & I.A) return bin & I.D ? 'da' : 'a';
  return null;
}
function read(f, inp, frozen) {
  const press = inp & ~f.prev & BTN;
  f.rt++; if (!frozen) for (let i = 0; i < RING; i++) f.ra[i]++;
  if (press) push(f, press, inp);
  if (inp & ~f.prev & I.U) f.ub = 0; else if (!frozen) f.ub++;
  // nút đứng dậy nhanh: Nhảy = bật dậy, Lướt = lăn, Nặng = đá
  { const e = inp & ~f.prev; if (e & (I.U | I.DASH | I.B)) { f.wk = e & I.B ? 3 : e & I.DASH ? 2 : 1; f.wt = 0; } else if (!frozen) f.wt++; }
  if (press & I.T) f.tb = 0; else f.tb++;
  // parry: chỉ tính lần bấm Đỡ mới, bấm liên tục thì không có cửa sổ parry
  if (!frozen) { f.gp++; f.gl++; } if (inp & ~f.prev & I.G) { f.gp = f.gl > 22 ? 0 : 99; f.gl = 0; }
  if (f.motion) {
    const h = inp & I.L ? -1 : inp & I.R ? 1 : 0, v = inp & I.D ? 0 : inp & I.U ? 2 : 1;
    f.hist.push(v * 3 + 2 + h); if (f.hist.length > 26) f.hist.shift();
    const d = inp & (I.L | I.R), pd = f.prev & (I.L | I.R); f.tap++;
    if (d && d !== pd) { if (d === f.tapDir && f.tap < 13) { push(f, I.DASH, inp); f.tap = 99; } else f.tap = 0; f.tapDir = d; }
  }
  f.prev = inp;
}
// Né: khi lướt, đạn xuyên qua người suốt cú lướt; vài khung đầu né được cả đòn cận chiến và vật.
// Sau mỗi lần né phải chờ DODGE_CD khung, lướt sớm hơn vẫn di chuyển nhưng không né được.
export const DODGE_CD = 48;
function dodge(g, f, n, full) { if (f.dcd > 0) return; f.dg = n; f.dcd = DODGE_CD; f.dhit = 0; f.inv = Math.max(f.inv, full); g.ev.push({ e: 'dodge', f: f.side }); }
function dodged(g, f, y) { if (f.dhit) return; f.dhit = 1; gain(f, 30); g.ev.push({ e: 'dodged', f: f.side, x: f.x, y }); }
function setFree(f) { f.stag = false; f.st = 'idle'; f.t = 0; f.m = null; f.mv = null; f.vx = 0; f.lights = 0; f.combo = 0; f.cdmg = 0; f.jug = 0; f.crouch = false; if (f.prev & I.D && f.y <= 0) { f.st = 'crouch'; f.crouch = true; } }

function act(g, f, inp) {
  const o = g.f[1 - f.side], fw = f.dir > 0 ? I.R : I.L, bk = f.dir > 0 ? I.L : I.R, ch = f.ch;
  f.t++; if (f.inv > 0) f.inv--; if (f.dg > 0) f.dg--; if (f.dcd > 0) f.dcd--;
  if (isFree(f)) {
    f.dir = Math.abs(o.x - f.x) > .05 ? (o.x > f.x ? 1 : -1) : f.dir;
    const k = take(f, (b, h) => wanted(f, b, h), k => !busyProj(g, f, k));
    if (k) { start(g, f, k); return; }
    if (has(f, I.DASH)) { f.st = heldAt(f, I.DASH) & bk ? 'bdash' : 'dash'; f.t = 0; wipe(f); f.crouch = false; if (f.st === 'bdash') { f.inv = 7; dodge(g, f, 13, 7); } else dodge(g, f, 13, 6); return; }
    if (inp & I.U) { f.st = 'prejump'; f.t = 0; f.vx = inp & fw ? f.dir * ch.walk * 1.35 * (f.form ? 1.12 : 1) : inp & bk ? -f.dir * ch.walk * 1.2 : 0; f.crouch = false; return; }
    f.crouch = !!(inp & I.D); f.vx = 0;
    if (inp & I.G) f.st = 'guard';
    else if (f.crouch) f.st = 'crouch';
    else if (inp & fw) { f.st = 'fwd'; f.vx = f.dir * ch.walk * (f.form ? 1.12 : 1); }
    else if (inp & bk) { f.st = 'back'; f.vx = -f.dir * ch.walk * .76; }
    else f.st = 'idle';
    f.x += f.vx; return;
  }
  switch (f.st) {
    case 'dash': f.x += f.dir * .13 * (f.t < 12 ? 1 : .3); if (f.t >= 17) setFree(f);
      else if (f.t > 9) { const k = take(f, (b, h) => wanted(f, b, h), k => !busyProj(g, f, k)); if (k) start(g, f, k); } break;
    case 'bdash': f.x -= f.dir * .12 * (f.t < 13 ? 1 : .2); if (f.t >= 22) setFree(f); break;
    case 'prejump': f.vx = jumpX(f, inp) || f.vx; // hướng bấm chậm hơn nút nhảy vài khung vẫn được tính
      if (has(f, I.S) && !busyProj(g, f, 's4')) { f.vx = 0; wipe(f); start(g, f, 's4'); break; } if (f.t >= 4) { f.st = 'jump'; f.t = 0; f.vy = JUMP; f.y = .01; f.aj = 1; f.asn = 0; g.ev.push({ e: 'jump', f: f.side }); } break;
    case 'jump': {
      const k = f.t > 2 && take(f, b => airWant(f, b), k => !busyProj(g, f, k)); if (k) start(g, f, k);
      else if (f.aj && has(f, I.DASH)) { f.aj = 0; f.st = 'adash'; f.t = 0; wipe(f); f.vy = 0; f.vx = (inp & bk ? -1 : 1) * f.dir * .17; dodge(g, f, 12, 5); g.ev.push({ e: 'dash', f: f.side }); break; }
      else if (f.aj && f.ub === 0 && f.t > 6) { f.aj = 0; f.t = 0; f.vy = JUMP * .82; f.vx = inp & fw ? f.dir * ch.walk * 1.35 : inp & bk ? -f.dir * ch.walk * 1.2 : f.vx * .5; g.ev.push({ e: 'jump', f: f.side }); }
      steer(f, inp); fly(g, f); break; }
    case 'adash': f.x += f.vx; if (f.t > 5) { const k = take(f, b => airWant(f, b), k => !busyProj(g, f, k)); if (k) { f.vx *= .45; start(g, f, k); break; } } if (f.t >= 12) { f.st = 'jump'; f.t = 7; f.vx *= .35; } break;
    case 'land': if (f.t >= f.land) setFree(f); break;
    case 'block':
      if (inp & I.G && has(f, I.S) && f.meter >= GC_COST && f.t > 1) { wipe(f); start(g, f, 'gc'); break; }
      if (inp & I.G && has(f, I.B) && f.meter >= PUSH_COST && f.t > 1) { f.meter -= PUSH_COST; wipe(f); f.kv = 0; f.stun = Math.min(f.stun, f.t + 8); if (o.y <= 0 && Math.abs(o.x - f.x) < 3) o.kv = f.dir * .34; g.ev.push({ e: 'push', f: f.side, x: f.x + f.dir * .6 }); }
      if (f.t >= f.stun) setFree(f); break;
    case 'hit': if (f.y > 0) fly(g, f); if (f.t >= f.stun && f.y <= 0) setFree(f); break;
    case 'air': fly(g, f); break;
    case 'down':
      if (has(f, I.DASH)) { f.wk = 2; f.wt = 0; }
      if (f.hp > 0 && f.wt <= 12 && f.t >= (f.hk ? 16 : 3)) { // đứng dậy nhanh
        const k = f.wk; f.wt = 99; wipe(f); f.dir = o.x > f.x ? 1 : -1; f.hk = 0;
        if (k === 3) { start(g, f, 'wk'); f.inv = 3; } else { f.st = k === 2 ? 'roll' : 'kip'; f.t = 0; f.inv = k === 2 ? 17 : 15; f.rd = (inp & (f.dir > 0 ? I.R : I.L)) ? f.dir : -f.dir; }
        g.ev.push({ e: 'wake', f: f.side, k }); break;
      }
      if (f.hp > 0 && f.t >= 26) { f.st = 'getup'; f.t = 0; f.inv = 20; f.dir = o.x > f.x ? 1 : -1; } break;
    case 'kip': if (f.t >= 13) { setFree(f); f.inv = 2; } break;
    case 'roll': if (f.t < 17) f.x += f.rd * .135; if (f.t >= 22) setFree(f); break;
    case 'getup': if (f.t >= 16) { setFree(f); f.inv = 4; } break;
    case 'thrown': break;
    case 'move': doMove(g, f, o); break;
  }
}
const jumpX = (f, inp) => { const v = f.ch.walk * (f.form ? 1.12 : 1), fw = f.dir > 0 ? I.R : I.L, bk = f.dir > 0 ? I.L : I.R; return inp & fw ? f.dir * v * 1.35 : inp & bk ? -f.dir * v * 1.2 : 0; };
// đang bay vẫn lái được: tăng tốc dần về hướng đang giữ, thả tay thì giữ đà
const steer = (f, inp) => { const w = jumpX(f, inp); if (w) f.vx += Math.max(-.006, Math.min(.006, w - f.vx)); };
const airWant = (f, b) => b & I.S && !f.asn ? 'as' : b & I.B ? 'jb' : b & I.A ? 'ja' : null;
function fly(g, f) {
  f.x += f.vx; f.y += f.vy; f.vy -= G;
  if (f.y <= 0 && f.vy < 0) {
    f.y = 0; f.vy = 0;
    if (f.st === 'air') { f.st = 'down'; f.t = 0; f.vx = 0; f.combo = 0; f.cdmg = 0; f.jug = 0; g.ev.push({ e: 'fall', f: f.side }); }
    else if (f.st === 'jump' || (f.m && f.m.air)) { const lag = f.m && f.m.lag || 4; if (f.m && f.m.dive) g.ev.push({ e: 'slam', f: f.side }); setFree(f); f.st = 'land'; f.crouch = false; f.land = lag; }
  }
}
function doMove(g, f, o) {
  const m = f.m, t = f.t;
  if (m.air) {
    if (f.contact) { const k = take(f, b => airWant(f, b), k => canCancel(g, f, k)); if (k) { f.vy = Math.max(f.vy, .05); start(g, f, k); return; } }
    if (m.dive) { if (t < m.su) { f.vy = 0; f.vx *= .8; f.y = Math.max(f.y, .02); return; } if (t === m.su) { f.vy = m.dive; f.vx = f.dir * m.dvx; } if (f.contact) f.vx = 0; }
    if (!m.dive && !m.hover) steer(f, g.inp[f.side]);
    if (m.hover && t <= m.su + (m.shots || 1) * (m.gap || 0)) { f.vy = .0; f.vx *= .85; }
    if (m.proj) for (let i = 0; i < (m.shots || 1); i++) if (t === m.su + i * (m.gap || 0)) shoot(g, f, o, m, i);
    fly(g, f); if (f.st === 'move' && t >= total(m)) { f.st = 'jump'; f.m = null; f.mv = null; } return; }
  if (f.grabbed) {                       // đang vật đối thủ
    if (!f.grabbed.cmd && t < f.grabbed.t + 8 && o.tb < 8) { // gỡ vật
      f.grabbed = null; for (const q of [f, o]) { q.st = 'block'; q.t = 0; q.stun = 16; q.m = null; q.mv = null; q.kv = -q.dir * .16; }
      g.ev.push({ e: 'tech', x: (f.x + o.x) / 2 }); return;
    }
    o.x = clampX(f.x + f.dir * .8);
    if (t === f.grabbed.t + 20) {
      hurt(g, f, o, m.dmg, true); if (m.heal) f.hp = Math.min(f.max, f.hp + Math.round(m.dmg * m.heal)); o.hk = m.grab === 2 ? 1 : 0; o.st = 'air'; o.t = 0; o.vy = .11; o.y = .3; o.vx = f.dir * (m.grab === 2 ? .03 : .06); o.jug = 9;
      g.stop = 9; g.ev.push({ e: 'hit', f: o.side, x: o.x, y: 1, heavy: 1, dmg: m.dmg, dir: f.dir });
    }
    if (t >= f.grabbed.t + 44) setFree(f); return;
  }
  // hủy chiêu
  if (f.contact === 1 && m.launch && !m.proj && !m.sup && !m.grab && f.ub < 6 && f.t - f.ct < 14 && f.hitN >= (m.hits || 1)) { f.st = 'jump'; f.t = 0; f.m = null; f.mv = null; f.crouch = false; f.vy = JUMP * .92; f.y = Math.max(f.y, .02); f.vx = f.dir * .055; f.aj = 1; f.asn = 0; f.ub = 9; g.ev.push({ e: 'jump', f: f.side }); return; }
  if (f.contact) { const k = take(f, (b, h) => wanted(f, b, h), k => canCancel(g, f, k)); if (k) { start(g, f, k); return; } }
  // Nhẹ và Nặng bấm lệch nhau 1-2 khung vẫn tính là vật
  if (t <= 2 && (f.mv === 'a' || f.mv === 'b') && has(f, f.mv === 'a' ? I.B : I.A)) { wipe(f); start(g, f, 't'); return; }
  if (m.inv && t >= m.inv[0] && t <= m.inv[1]) f.inv = Math.max(f.inv, 1);
  f.armor = m.armor && t >= m.armor[0] && t <= m.armor[1] && !f.armored ? 1 : 0; if (t === 1) f.armored = false;
  if (m.v && t >= m.v0 && t < m.v1 && !(m.v > 0 && f.contact === 2 && !m.hits)) f.x += f.dir * m.v;
  if (!m.vy && f.y > 0) { f.y = Math.max(0, f.y - .07); f.vy = 0; } // siêu chiêu nối từ đòn bay thì hạ xuống sàn
  if (m.vy) { if (t === (m.jumpAt || Math.max(1, m.su - (m.guard === 'high' ? 20 : 2)))) { f.vy = m.vy; f.y = .01; } if (f.y > 0) { f.y += f.vy; f.vy -= G; if (f.y <= 0) { f.y = 0; f.vy = 0; } } }
  if (m.pull && t >= m.pull[0] && t <= m.pull[1] && o.inv <= 0 && o.hp > 0 && is(o, 'pull')) { const dx = o.x - f.x; if (Math.abs(dx) < m.pr && Math.abs(dx) > 1.05 && (m.both || dx * f.dir > 0)) o.x -= Math.sign(dx) * .055; }
  if (m.drink && t === m.su) { f.dk++; f.hp = Math.min(f.max, f.hp + m.drink[0]); gain(f, m.drink[1]); g.ev.push({ e: 'heal', f: f.side }); }
  if (m.tele === t) { const s = o.x > f.x ? 1 : -1; let nx = o.x + s * .95; if (Math.abs(nx) > WALL) nx = o.x - s * .95; g.ev.push({ e: 'tele', x: f.x, nx, f: f.side }); f.x = nx; f.dir = o.x > f.x ? 1 : -1; }
  if (m.proj) {
    const n = m.shots || 1; for (let i = 0; i < n; i++) if (t === m.su + i * (m.gap || 0)) shoot(g, f, o, m, i);
  }
  if (t >= total(m) && f.y <= 0) setFree(f);
}
function shoot(g, f, o, m, i) {
  const p = m.proj, sp = p.spike;
  g.p.push({ id: ++g.n, o: f.side, k: f.mv, kind: p.kind, m: p, x: sp ? clampX((p.max ? f.x + f.dir * Math.max(.6, Math.min(p.max, (o.x - f.x) * f.dir)) : o.x) + (p.multi ? (i % 3 - 1) * .35 : 0)) : f.x + f.dir * (p.at || .7), y: p.y + (m.air ? f.y : 0) + (p.multi && !sp ? (i % 3 - 1) * .22 : 0), n: p.n || 1, cd: 0, u: f.uid, vx: f.dir * p.v, vy: p.vy || 0, t: 0, d: f.dir, c: f.c, dead: 0 });
  g.ev.push({ e: 'shot', f: f.side, kind: p.kind });
}
const vuln = d => d.inv <= 0 && is(d, 'hurt') && !(d.st === 'air' && d.jug >= 6) && d.hp > 0;
const low = d => d.crouch || d.st === 'crouch';
function guards(d, from, guard, inp) {
  if (!grounded(d) || !(isFree(d) || d.st === 'block')) return false;
  const away = from >= d.x ? I.L : I.R; if (!(inp & (away | I.G))) return false; // giữ Đỡ thì đỡ được cả hai phía
  const c = !!(inp & I.D); return guard === 'low' ? c : guard === 'high' ? !c : true;
}
function hurt(g, a, d, dmg, thr, sup) {
  const sc = thr && !d.combo ? 1 : Math.max(.25, 1 - Math.max(0, d.combo - 1) * .11);
  const v = Math.max(1, Math.round(dmg * powOf(a) * sc));
  d.hp = Math.max(0, d.hp - v); d.combo++; d.cdmg += v;
  if (g.dummy && d.hp <= 0) d.hp = 1;
  if (!sup) gain(a, v * .85); gain(d, v * .5);
  return v;
}
function land(g, a, d, h, inp) {
  // h: {dmg, guard, from, dir, push, hs, bs, kd, launch, heavy, x, y, sup}
  if (d.gp <= PARRY && grounded(d) && (isFree(d) || d.st === 'block')) { // parry
    d.gp = 99; d.gl = 99; gain(d, 70); d.kv = 0; g.stop = Math.max(g.stop, 13); g.ev.push({ e: 'parry', f: d.side, x: h.x, y: h.y });
    if (h.melee && !h.sup) { a.st = 'hit'; a.t = 0; a.stun = 27; a.stag = true; a.m = null; a.mv = null; a.crouch = false; a.vx = 0; a.vy = Math.min(0, a.vy); a.combo = 0; a.cdmg = 0; a.jug = 0; a.inv = 0; a.kv = h.dir * -.05; setFree(d); }
    else { d.st = 'block'; d.t = 0; d.stun = 5; d.gp = 0; d.m = null; d.mv = null; } // đạn và siêu chiêu: đỡ sạch, cửa sổ được nối dài
    return 3;
  }
  if (d.st === 'move' && d.m.ctr && !d.on && d.t >= d.m.ctr[0] && d.t <= d.m.ctr[1] && !h.sup) { // thế phản đòn
    d.on = 1; d.t = d.m.su - 6; d.inv = 14; d.dir = h.dir > 0 ? -1 : 1; g.stop = Math.max(g.stop, 14); g.ev.push({ e: 'ctr', f: d.side, x: h.x, y: h.y });
    if (h.melee) { a.st = 'hit'; a.t = 0; a.stun = 30; a.stag = true; a.m = null; a.mv = null; a.crouch = false; a.vx = 0; a.vy = Math.min(0, a.vy); a.combo = 0; a.cdmg = 0; a.jug = 0; a.inv = 0; } return 3;
  }
  if (guards(d, h.from, h.guard, inp)) {
    d.st = 'block'; d.t = 0; d.stun = h.bs; d.crouch = !!(inp & I.D); d.vx = 0; d.kv = h.dir * h.push * 1.15; d.m = null; d.mv = null;
    if (h.chip) { d.hp = Math.max(1, d.hp - Math.round(h.dmg * powOf(a) * .1)); }
    if (!h.sup) gain(a, h.dmg * .3); gain(d, h.dmg * .25);
    g.stop = Math.max(g.stop, 5); g.ev.push({ e: 'block', f: d.side, x: h.x, y: h.y, dir: h.dir }); return 2;
  }
  if (d.armor && !h.sup) {
    d.armor = 0; d.armored = true; const v = Math.round(h.dmg * powOf(a) * .7); d.hp = Math.max(1, d.hp - v);
    g.stop = Math.max(g.stop, 6); g.ev.push({ e: 'armor', f: d.side, x: h.x, y: h.y }); return 2;
  }
  const counter = d.st === 'move' && d.t <= d.m.su && !d.grabbed;
  if (!(d.st === 'hit' || d.st === 'air')) { d.combo = 0; d.cdmg = 0; d.jug = 0; }
  const v = hurt(g, a, d, h.dmg * (counter ? 1.2 : 1), false, h.sup);
  const was = d.st === 'air' || !grounded(d);
  d.m = null; d.mv = null; d.t = 0; d.vx = 0; d.crouch = false; d.grabbed = null; d.dir = -h.dir; d.stag = false;
  if (h.launch || h.kd || was || d.hp <= 0 || d.combo >= 12) {
    d.hk = h.sup ? 1 : 0; if (was) d.jug++; d.st = 'air'; d.y = Math.max(d.y, .02); d.vy = h.launch || (was ? .085 : .075); d.vx = h.dir * (d.hp <= 0 ? .07 : .035);
  } else { d.st = 'hit'; d.stun = h.hs + (counter ? 4 : 0); d.kv = h.dir * h.push; }
  g.stop = Math.max(g.stop, stopFor(h));
  g.ev.push({ e: 'hit', f: d.side, x: h.x, y: h.y, heavy: h.heavy, dmg: v, counter, combo: d.combo, cdmg: d.cdmg, sup: h.sup, dir: h.dir, multi: h.multi }); return 1;
}
// ---------- Khung va chạm ----------
// Mọi va chạm đều là hình chữ nhật [trái, phải, dưới, trên]. Chế độ luyện tập vẽ đúng các khung này.
const span = (f, a, b, y0, y1) => f.dir > 0 ? [f.x + a, f.x + b, y0, y1] : [f.x - b, f.x - a, y0, y1];
const touch = (r, s) => r[0] <= s[1] && s[0] <= r[1] && r[2] < s[3] && s[2] < r[3];
export const pushBox = f => [f.x - HALF, f.x + HALF, f.y, f.y + 1.3];
export function hurtBoxes(f) { // thân, và tay chân vươn ra khi đánh hụt: đối thủ có thể đánh vào đó
  const L = [[f.x - HALF, f.x + HALF, f.y, f.y + (low(f) && grounded(f) ? 1.3 : 1.85)]], m = f.m;
  if (f.st === 'move' && m.reach > 1 && !m.proj && !m.grab && !m.ctr && !m.sup && !m.both && !m.air && !m.hits && f.t >= m.su && f.t < m.su + m.ac + 7) { const y = f.y + (m.guard === 'low' ? .15 : .85); L.push(span(f, HALF, HALF + (m.reach - HALF) * .5, y, y + .45)); }
  return L;
}
export function hitBox(f) { // khung gây sát thương đang bật, không có thì null
  const m = f.m; if (f.st !== 'move' || m.proj || m.grab || f.grabbed || m.drink || m.ctr && !f.on || m.dive && f.contact) return null;
  const n = f.hitN, s = m.su + n * (m.gap || 0); if (n >= (m.hits || 1) || f.t < s || f.t >= s + m.ac) return null;
  return span(f, m.both ? -m.reach : HALF - .25, m.reach, f.y + (m.air ? -.35 : m.y0), f.y + (m.air ? 1.3 : m.y1));
}
export function grabBox(f) { const m = f.m; return f.st === 'move' && m.grab && !f.grabbed && !f.contact && f.t >= m.su && f.t < m.su + m.ac ? span(f, .1, m.reach, f.y, f.y + 1.3) : null; }
export function projBox(s) {
  const m = s.m; if (m.spike && s.t < m.delay || m.mine && s.t < 22) return null;
  const hi = s.y + (m.spike ? 1.7 : m.mine ? .5 : m.kind === 'wall' || m.up ? 1.2 : m.r), lo = s.y - (m.spike || m.mine ? 0 : m.kind === 'wall' || m.up ? .9 : m.r), w = m.r - .06;
  if (m.len) return s.d > 0 ? [s.x - .18, s.x + m.len - HALF, lo, hi] : [s.x - m.len + HALF, s.x + .18, lo, hi]; return [s.x - w, s.x + w, lo, hi];
}
const strikes = (box, d) => hurtBoxes(d).some(h => touch(box, h));
// hitstop theo lực đòn: đòn nặng khựng lâu hơn, đòn nhiều nhịp khựng ngắn để không bị giật cục
const stopFor = h => h.multi ? 4 : h.sup ? 14 : Math.max(6, Math.min(13, Math.round(4 + h.dmg / 11)));
export function step(g, i1, i2) {
  g.ev.length = 0; const inp = g.inp = [i1, i2], [p, q] = g.f;
  const frozen = g.freeze > 0 || g.stop > 0; read(p, i1, frozen); read(q, i2, frozen);
  if (g.freeze > 0) { g.freeze--; return; }
  if (g.stop > 0) { g.stop--; return; }
  act(g, p, i1); act(g, q, i2);
  for (const f of g.f) if (f.form) { if (!g.dummy) f.meter = Math.max(0, f.meter - METER / FORM_TIME); if (f.meter <= 0 && !(f.st === 'move' && f.mv === 'x')) { f.form = 0; f.meter = 0; g.ev.push({ e: 'unform', f: f.side }); } }
  for (const f of g.f) { if (Math.abs(f.kv) > .002) { const o = g.f[1 - f.side], nx = f.x + f.kv; if (Math.abs(nx) > WALL && (f.st === 'hit' || f.st === 'block') && grounded(o)) o.x -= f.kv * .9; f.x = nx; f.kv *= .84; } else f.kv = 0; f.x = clampX(f.x); }
  p.x = clampX(p.x); q.x = clampX(q.x);
  const thrown = p.st === 'thrown' || q.st === 'thrown';
  if (!thrown && Math.abs(p.y - q.y) < 1.3 && is(p, 'push') && is(q, 'push')) {
    const dx = q.x - p.x, ov = HALF * 2 - Math.abs(dx);
    if (ov > 0) { const s = (dx || (g.time & 1 ? 1 : -1)) > 0 ? 1 : -1; p.x -= s * ov / 2; q.x += s * ov / 2; const cp = clampX(p.x), cq = clampX(q.x); if (cp !== p.x) q.x = clampX(q.x + cp - p.x); if (cq !== q.x) p.x = clampX(p.x + cq - q.x); p.x = clampX(p.x); q.x = clampX(q.x); }
  }
  // va chạm cận chiến: xét cả hai bên rồi mới áp dụng, để không ai được ưu tiên
  const hits = [], grabs = [];
  for (const a of g.f) {
    const d = g.f[1 - a.side], m = a.m; if (a.st !== 'move' || m.proj || a.grabbed || m.ctr && !a.on || m.drink) continue;
    if (m.grab) {
      const b = grabBox(a); if (b && grounded(d) && vuln(d) && is(d, 'thr') && (d.x - a.x) * a.dir > 0 && touch(b, pushBox(d))) grabs.push(a); continue;
    }
    if (m.dive && a.contact) continue;
    const n = a.hitN, s = m.su + n * (m.gap || 0); if (n >= (m.hits || 1)) continue;
    if (a.t >= s + m.ac && n < (m.hits || 1)) { a.hitN++; continue; }
    const box = hitBox(a); if (!box || !strikes(box, d)) continue;
    if (d.dg > 0 && d.inv > 0) dodged(g, d, 1.1);
    if (vuln(d)) hits.push([a, d, m, n, a.t, a.mv]);
  }
  for (const [a, d, m, n, at, amv] of hits) {
    const end = n === (m.hits || 1) - 1, rem = total(m) - at;
    const stunH = m.air ? 20 : end ? rem + m.advH : m.gap + m.ac + 8, stunB = m.air ? 15 : end ? Math.max(6, rem + m.advB) : m.gap + m.ac + 6;
    const r = land(g, a, d, { dmg: m.dmg, guard: m.guard, from: a.x, dir: d.x === a.x ? a.dir : Math.sign(d.x - a.x), push: end ? m.push : .03, hs: stunH, bs: stunB, kd: end && m.kd, launch: end && m.launch, heavy: m.heavy || (end && (m.sup || m.launch)), x: a.x + Math.sign(d.x - a.x || a.dir) * Math.min(m.reach, Math.max(.2, Math.abs(d.x - a.x) - .2)), y: Math.max(.5, m.guard === 'low' ? .4 : 1.1 + d.y * .7), melee: 1, multi: !end, sup: m.sup, chip: amv[0] === 's' || m.sup }, inp[d.side]);
    if (a.st === 'move') { a.hitN = n + 1; a.contact = r; a.ct = a.t; }
    if (r === 1 && m.heal) { a.hp = Math.min(a.max, a.hp + Math.round(m.dmg * m.heal)); g.ev.push({ e: 'heal', f: a.side }); }
  }
  if (grabs.length === 2) { for (const f of g.f) { f.st = 'block'; f.t = 0; f.stun = 16; f.m = null; f.mv = null; f.kv = -f.dir * .16; } g.ev.push({ e: 'tech', x: (p.x + q.x) / 2 }); }
  else if (grabs.length) { const a = grabs[0], d = g.f[1 - a.side]; if (a.st === 'move' && vuln(d)) { a.grabbed = { t: a.t, cmd: a.m.grab === 2 }; a.contact = 1; a.y = 0; d.st = 'thrown'; d.t = 0; d.m = null; d.mv = null; d.crouch = false; d.dir = -a.dir; d.combo = 0; d.cdmg = 0; g.ev.push({ e: 'grab', f: a.side }); } }
  // nếu người vật bị ngắt thì thả đối thủ ra
  for (const f of g.f) if (f.st === 'thrown' && !g.f[1 - f.side].grabbed) setFree(f);
  for (const s of g.p) {
    s.t++; const m = s.m, d = g.f[1 - s.o], a = g.f[s.o];
    if (!m.spike) { s.x += s.vx; s.y += s.vy; if (m.home) { const ty = d.y + 1; s.y += Math.max(-m.home, Math.min(m.home, ty - s.y)); } }
    if (m.ret && s.t === m.ret) { s.vx = -s.vx; s.n = 1; s.cd = 0; }
    if (s.cd > 0) s.cd--;
    if (s.t > m.life || Math.abs(s.x) > WALL + 1.5 || s.vy < 0 && s.y < .1 || m.ret && s.t > m.ret && (s.x - a.x) * s.d < .3 || m.len && (a.st !== 'move' || a.uid !== s.u)) { s.dead = 1; continue; }
    if (m.spike && s.t < m.delay) continue;
    if (!m.spike && !m.mine && !m.len) for (const z of g.p) if (z.o !== s.o && !z.dead && !z.m.spike && !z.m.mine && !z.m.len && Math.abs(z.x - s.x) < z.m.r + s.m.r && Math.abs(z.y - s.y) < .8) { for (const e of [s, z]) if (e.m.tough && !e.tg) e.tg = 1; else if (--e.n <= 0) e.dead = 1; g.ev.push({ e: 'clash', x: (z.x + s.x) / 2, y: s.y }); }
    if (!m.spike && !m.len && d.st === 'move' && d.m.anti && d.t >= d.m.su - 3 && d.t < lastActive(d.m) && Math.abs(d.x - s.x) < d.m.reach) { s.dead = 1; g.ev.push({ e: 'clash', x: s.x, y: s.y }); }
    if (s.dead) continue;
    const box = projBox(s), end = s.n <= 1; if (!box || !strikes(box, d)) continue;
    if (d.dg > 0) { dodged(g, d, Math.max(.6, s.y)); continue; }
    if (!s.cd && vuln(d)) {
      const dir = m.spike || m.mine ? (d.x >= a.x ? 1 : -1) : s.d;
      land(g, a, d, { dmg: m.dmg, guard: m.low ? 'low' : 'mid', from: m.spike || m.mine ? a.x : s.x - Math.sign(s.vx || s.d) * 2, dir, push: end ? .1 : m.len ? .05 : .03, hs: 24, bs: 18, kd: end && (m.kd || m.len), launch: m.up || 0, heavy: end && (m.kd || m.len), x: m.len ? d.x - s.d * .3 : s.x, y: Math.max(.4, m.spike ? .8 : s.y), multi: !end || m.multi, sup: m.len || m.multi && s.k === 'x', chip: 1 }, inp[d.side]);
      if (--s.n <= 0) s.dead = 1; else s.cd = m.len ? 5 : 8;
    }
  }
  if (g.p.length) g.p = g.p.filter(s => !s.dead);
  if (!g.dummy) {
    g.time--;
    if (p.hp <= 0 || q.hp <= 0) g.over = p.hp <= 0 && q.hp <= 0 ? 2 : p.hp <= 0 ? 1 : 0;
    else if (g.time <= 0) { const a = p.hp / p.max, b = q.hp / q.max; g.over = Math.abs(a - b) < .001 ? 2 : a > b ? 0 : 1; }
  }
}

// ---------- Sao chép và băm trạng thái (cần cho chơi online) ----------
export function cloneGame(g) {
  return { ...g, f: g.f.map(f => ({ ...f, hist: f.hist.slice(), rb: f.rb.slice(), ri: f.ri.slice(), ra: f.ra.slice(), rr: f.rr.slice(), grabbed: f.grabbed && { ...f.grabbed } })), p: g.p.map(s => ({ ...s })), ev: [] };
}
export function hashGame(g) {
  let h = 2166136261; const add = v => { h = Math.imul(h ^ (Math.round(v * 4096) | 0), 16777619); };
  add(g.time); add(g.stop); for (const f of g.f) { for (const k of ['x', 'y', 'hp', 'meter', 't', 'stun', 'inv', 'combo', 'form', 'uid']) add(f[k]); add(f.st.length); } for (const s of g.p) { add(s.x); add(s.y); add(s.t); }
  return h >>> 0;
}

// Giai đoạn của đòn đang ra, dùng cho thước khung hình ở chế độ luyện tập
export function phaseOf(f) {
  if (f.st === 'move') { const m = f.m; return f.grabbed ? 'ac' : f.t < m.su ? 'su' : f.t < lastActive(m) ? 'ac' : 're'; }
  return isFree(f) ? 'free' : f.st === 'hit' || f.st === 'air' || f.st === 'block' || f.st === 'down' || f.st === 'thrown' ? 'stun' : 'mv';
}

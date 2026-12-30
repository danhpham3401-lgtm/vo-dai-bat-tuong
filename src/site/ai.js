// Người chơi máy. Mỗi tướng có một "chiến thuật" (POLICY) riêng, được tìm bằng cách cho tự đấu.
import { I, movesOf, FORM_X, canCancel, isFree, total, HALF, WALL, METER } from './engine.js';
export const LEVELS = {
  easy: { react: 30, block: .25, combo: .25, aa: .2, punish: .25, think: 26, parry: .03, gc: .02, wake: .15, dodge: .12 },
  normal: { react: 21, block: .5, combo: .55, aa: .45, punish: .5, think: 14, parry: .1, gc: .06, wake: .45, dodge: .38 },
  hard: { react: 14, block: .76, combo: .9, aa: .75, punish: .85, think: 5, parry: .2, gc: .1, wake: .8, dodge: .7 },
};
export const BASE = { pref: 1.8, agg: 1, ret: .5, jump: .25, guard: .6, dash: .3, t: .8, a: 1, b: 1, da: .8, db: .7, s1: 1, s2: .8, s3: .2, x: 2, fb: .7, s4: .6, as: .5, tf: 1.5, s12: 1, s22: 1, s32: .3, s42: .6, as2: .6, x2: .7 };
const GROUND = ['a', 'b', 'da', 'db', 's1', 's2', 's3', 's4', 'fb', 'x', 't', 'tf'];
const wOf = (pol, f, k) => pol[f.form && pol[k + '2'] !== undefined ? k + '2' : k], fullX = f => f.meter >= (f.form ? FORM_X : METER);
export const mkAI = (pol, lv, rng) => ({ pol: { ...BASE, ...pol }, lv, rng, q: [], wait: 0, seenU: -1, blockU: false, jumpR: null, pj: {}, cc: -1, ja: 0 });
const press = { a: I.A, b: I.B, da: I.A | I.D, db: I.B | I.D, s1: I.S, s3: I.S | I.D, s4: I.S | I.U, x: I.X, t: I.T, tf: I.F };
const bits = (k, fw) => k === 's2' ? I.S | fw : k === 'fb' ? I.B | fw : press[k];
const eff = m => (m.proj ? 0 : m.reach + HALF * .8 + (m.v > 0 ? m.v * Math.max(0, Math.min(m.v1, m.su + 2) - m.v0) : 0));
const dmgOf = m => m.proj ? m.proj.dmg * (m.shots || 1) * (m.proj.n || 1) : m.dmg * (m.hits || 1);
export function think(ai, g, i) {
  const f = g.f[i], o = g.f[1 - i], { lv, pol, rng } = ai, d = Math.abs(o.x - f.x), right = o.x > f.x, fw = right ? I.R : I.L, bk = right ? I.L : I.R;
  if (g.stop > 0 || g.freeze > 0) return f.prev & (I.L | I.R | I.D);
  const seen = o.st === 'move' && o.t >= lv.react;
  if (o.st === 'move' && o.uid !== ai.seenU) { ai.seenU = o.uid; ai.blockU = rng() < lv.block; ai.parU = rng() < lv.parry; ai.lowU = rng() < .72; ai.pun = rng() < lv.punish; }
  const guard = () => { const m = o.m, air = o.y > .2; let dn = air ? 0 : ai.lowU === false ? 0 : I.D; if (seen && m) dn = m.guard === 'low' ? I.D : m.guard === 'high' ? 0 : dn; return bk | dn; };
  if (f.st === 'thrown') return f.t === 3 && rng() < lv.block * .45 ? I.T : 0;
  if (f.st === 'block' || f.st === 'hit' || f.st === 'air' || f.st === 'down' || f.st === 'getup') { ai.q.length = 0; ai.wait = 0;
    if (f.st === 'down' && f.hp > 0) { if (f.t === 1) { const r = rng(); ai.wk = rng() < lv.wake ? (r < .36 ? I.U : r < .62 ? I.DASH | bk : r < .82 ? I.DASH | fw : I.B) : 0; } return ai.wk && f.t === (f.hk ? 17 : 4) ? ai.wk : 0; }
    if (f.st === 'block' && f.t === 3 && d < 1.9 && !g.p.length) { const r = rng(); if (f.meter >= 500 && r < lv.gc) return I.G | I.S; if (f.meter >= 250 && Math.abs(f.x) > WALL - 1 && r < lv.gc * 2) return I.G | I.B; }
    if (f.st === 'block' || ai.blockU || f.st === 'getup') return guard(); return 0; }
  if (f.st === 'move') {
    ai.q.length = 0;
    if (f.contact && f.ct !== ai.cc && f.t > f.ct && !f.m.air) {
      ai.cc = f.ct; ai.go = null; const hit = f.contact === 1;
      if (rng() < (hit ? lv.combo : .3)) {
        let best = null, bv = 0; const rem = hit && o.st === 'hit' ? o.stun - o.t : 12;
        for (const k of ['a', 'b', 'fb', 'db', 's1', 's2', 's3', 's4', 'x']) {
          const m = movesOf(f)[k]; if (m.grab || m.ctr || m.drink || m.proj && m.proj.mine || !can(g, f, k)) continue;
          const reach = m.proj ? !m.up && (m.proj.spike || d < 3) : d + .15 <= eff(m) + (m.tele ? 9 : 0); if (!reach) continue;
          const travel = m.proj ? m.su + (m.proj.spike ? m.proj.delay : (d - .7) / (m.proj.v || 9)) : m.su;
          let v = dmgOf(m) * (hit ? (travel < rem ? 1 : o.st === 'air' && m.su < 14 ? .5 : .08) : (m.advB > -6 || m.proj ? .6 : .05));
          if (k === 'x' && !hit) v = 0; if (k === 'a' && hit) v += 45; if (k === 'b' && hit && travel < rem) v += 70; v *= .7 + rng() * .6; if (v > bv) { bv = v; best = k; }
        }
        if (bv > 12) ai.go = best;
        if (hit && f.m.launch && !f.m.proj && f.mv[0] === 's' && rng() < .7 && !(best === 'x')) ai.go = 'jc';
        if (hit && !f.form && f.meter >= METER && rng() < pol.tf * .15) ai.go = 'tf';
      }
    }
    if (ai.go === 'jc') { if (f.hitN >= (f.m.hits || 1) && f.t > f.ct) { ai.go = null; ai.ja = 2; return I.U | fw; } return 0; }
    if (ai.go && f.contact) { if (canCancel(g, f, ai.go) && !(f.prev & (I.A | I.B | I.S | I.X))) { const k = ai.go; ai.go = null; return bits(k, fw); } }
    return 0;
  }
  if (f.y > 0) {                          // trên không
    if (f.st === 'jump' && ai.ja === 2 && o.y > 0 && d < 1.6 && Math.abs(o.y - f.y) < 1.2) { ai.ja = 3; return I.A; }
    if (ai.ja === 3 && f.st === 'move' && f.contact && !(f.prev & (I.A | I.B | I.S))) { return f.mv === 'ja' ? I.B : f.mv === 'jb' ? (ai.ja = 0, I.S) : 0; }
    if (ai.ja === 1 && f.st === 'jump' && f.vy < .05 && f.y > .9) { const m = movesOf(f).as; if (ai.asR === undefined) ai.asR = rng() < wOf(pol, f, 'as') * .5; if (ai.asR && !busy(g, f, 'as') && (m.dive ? d < 2.4 : d > 1.2)) { ai.ja = 0; ai.asR = undefined; return I.S; } }
    if (ai.ja === 1 && f.st === 'jump' && f.vy < .03 && d < 1.9 && f.y < 1.9) { ai.ja = 0; return rng() < .7 ? I.B : I.A; } return 0;
  }
  ai.asR = undefined; if (!isFree(f)) return 0;
  // trừng phạt đối thủ vừa bị parry
  if (o.stag && o.st === 'hit' && o.y <= .3) { const rem = o.stun - o.t; let best = null, bv = 0; for (const k of ['a', 'b', 's1', 's2', 'x']) { const m = movesOf(f)[k]; if (m.proj || m.grab || m.ctr || k === 'x' && !fullX(f)) continue; if (m.su < rem && d <= eff(m) - .05) { const v = (dmgOf(m) + (k === 'b' ? 90 : 0)) * (.8 + rng() * .4); if (v > bv) { bv = v; best = k; } } } if (best && o.t > 4) { ai.q.length = 0; return bits(best, fw); } if (!best) return fw; return 0; }
  // parry: bấm Đỡ ngay trước khi đòn chạm
  if (o.st === 'move' && ai.parU && !o.m.proj && !o.m.grab && d < eff(o.m) + .4) { const w = o.m.su - o.t; if (w <= 5 && w >= 1) { ai.parU = false; ai.q.length = 0; ai.q.push([I.G, 8]); return I.G; } if (w > 5) return 0; }
  // đạn đang bay tới
  for (const p of g.p) if (p.o !== i) {
    const m = p.m; if (m.mine) { if (Math.abs(p.x - f.x) < 1.3 && (p.x - f.x) * (right ? 1 : -1) > 0 && p.t > 25 && ai.pj[p.id] === undefined) { ai.pj[p.id] = 1; if (rng() < lv.block) { ai.ja = 1; return I.U | fw; } } continue; } const eta = m.len ? 3 : m.spike ? m.delay - p.t : (Math.abs(p.x - f.x) - .5) / Math.max(.03, Math.abs(p.vx)), toward = m.spike || m.len ? (f.x - p.x) * p.d > -.5 || m.spike : (f.x - p.x) * p.vx > 0;
    if (!toward) continue; if (ai.pj[p.id] === undefined) { const r = rng(); ai.pj[p.id] = r < lv.block + .1 ? (rng() < .3 + pol.jump * .4 && !m.multi ? 2 : 1) : 0; }
    const c = ai.pj[p.id];
    if (c === 2 && eta < 17 && eta > 8 && !m.spike) { ai.pj[p.id] = 1; ai.ja = 1; return I.U | fw; }
    if (c && eta < 22 && eta > 12 && movesOf(f).s1.anti && !m.spike && ai.cl !== p.id) { ai.cl = p.id; if (rng() < .75) return I.S; }
    // né: lướt xuyên qua đạn để vừa tránh vừa áp sát
    if (eta < 6 && eta > -2 && f.dcd <= 0) { ai.dz = ai.dz || {}; if (ai.dz[p.id] === undefined) ai.dz[p.id] = rng() < lv.dodge * (m.len ? .3 : 1); if (ai.dz[p.id]) { ai.dz[p.id] = false; ai.pj[p.id] = 0; ai.q.length = 0; return fw | I.DASH; } }
    if (c && eta < 9) { ai.q.length = 0; return bk | I.D; }
  }
  // phạt đòn hụt / đòn không an toàn
  if (seen && ai.pun && !o.grabbed) {
    const rem = total(o.m) - o.t, past = o.t > o.m.su + ((o.m.hits || 1) - 1) * (o.m.gap || 0) + (o.m.proj ? 0 : o.m.ac);
    if (past && o.inv <= 0) { let best = null, bv = 0; for (const k of ['a', 'b', 'db', 'fb', 's1', 's2', 's3', 's4', 'x', 't']) { const m = movesOf(f)[k]; if (k === 'x' && !fullX(f) || m.up || m.ctr || m.drink || m.proj && m.proj.mine) continue; if (busy(g, f, k) || m.proj && m.proj.max && d > m.proj.max) continue; const tr = m.proj ? m.su + (m.proj.spike ? m.proj.delay : Math.max(0, d - .7) / (m.proj.v || 9)) : m.su; if (tr < rem && (m.proj || d <= eff(m) - .05)) { const v = (dmgOf(m) + (k === 'b' ? 90 : k === 'a' ? 50 : 0)) * (.8 + rng() * .4); if (v > bv) { bv = v; best = k; } } } if (best) { ai.q.length = 0; ai.pun = false; return bits(best, fw); }
      if (rem > 14 && d < 3.2) return fw; }
  }
  if (o.st === 'move' && ai.blockU && !o.m.proj && !(o.m.grab) && d < eff(o.m) + 1.1) { if (seen || o.t > 3 && rng() < .5) { const past = o.t > lastA(o.m); if (!past) { ai.q.length = 0; return guard(); } } }
  if (seen && o.m.ctr && !o.on && o.t < o.m.ctr[1]) return d < 1.3 && rng() < .3 ? I.T : bk;
  if (seen && ai.blockU && o.m.grab === 2 && o.t < o.m.su) return I.U | bk;
  // chống nhảy
  if (o.st === 'jump' && o.y > .5 && o.t > lv.react * .7) {
    if (ai.jumpR === null) ai.jumpR = rng() < lv.aa ? (rng() < .75 ? 2 : 1) : 0;
    if (ai.jumpR && d < 2.1 && o.vy < .02) { if (ai.jumpR === 2) { const m = movesOf(f).s3; if (!m.grab && !busy(g, f, 's3') && o.y < 1.7 && d < (m.proj ? 2.1 : eff(m) + .35)) { ai.jumpR = 1; return bits('s3', fw); } if (m.grab && d < 1.8 && o.y < 1.5) { ai.jumpR = 1; return I.B; } } if (o.y < 1.2) return bk; }
  } else if (o.y <= 0) ai.jumpR = null;
  if (ai.q.length) { const q = ai.q[0]; if (--q[1] <= 0) ai.q.shift(); return q[0]; }
  if (ai.wait > 0) { ai.wait--; return ai.hold || 0; }
  // thế trung lập: bốc thăm theo trọng số chiến thuật
  const op = [], add = (w, fn) => { if (w > 0) op.push([w, fn]); }, down = o.st === 'down' || o.st === 'getup' || o.st === 'air';
  for (const k of GROUND) {
    const m = movesOf(f)[k]; let w = wOf(pol, f, k); if (busy(g, f, k) || k === 'x' && !fullX(f) || k === 'tf' && (f.form || f.meter < METER)) continue; if (k === 'tf') { add(w * (d > 1.8 || down ? 1 : .3), () => ai.q.push([I.F, 1])); continue; } if (k === 'x' && f.form) w *= f.meter < 480 ? 2.5 : .25; if (m.drink) { add(w * (down ? 2 : d > 3.2 ? .8 : .01), () => ai.q.push([bits(k, fw), 1])); continue; } if (m.ctr) { add(!down && d < 2.6 ? w * .5 : 0, () => { ai.q.push([bits(k, fw), 1]); ai.wait = lv.think * rng() | 0; ai.hold = 0; }); continue; } if (m.proj && m.proj.mine) { add(w * (d > 2 ? .8 : .1), () => { ai.q.push([bits(k, fw), 1]); }); continue; } if (down && !(m.proj && !m.proj.spike && d > 2.5)) w *= .03;
    if (m.proj) w *= m.up ? .02 : k === 'x' ? .6 : m.proj.len && m.proj.len < 9 ? (d < m.proj.len ? .8 : .02) : d > 1.6 ? 1 : .15; if (m.proj && m.proj.max && d > m.proj.max + .3) w *= .05; if (m.proj) ; else if (m.tele) w *= d > 1.2 && d < 5 ? .8 : .2; else if (m.grab) w *= d < m.reach + HALF ? (o.st === 'guard' ? 7 : 2) : 0; else w *= d <= eff(m) ? 1 : d <= eff(m) + .25 ? .15 : 0;
    add(w, () => { ai.q.push([bits(k, fw), 1]); ai.wait = lv.think * rng() | 0; ai.hold = 0; });
  }
  const far = d - (down ? Math.min(pol.pref, 1.5) : pol.pref), cornered = Math.abs(f.x) > WALL - .8;
  add(pol.agg * Math.max(0, far) + .15, () => ai.q.push([fw, 5 + rng() * 10 | 0]));
  add((pol.ret * Math.max(0, -far) + .08) * (cornered ? .2 : 1), () => ai.q.push([bk, 5 + rng() * 10 | 0]));
  if (far > 1.2) add(pol.dash * far * .5, () => ai.q.push([fw | I.DASH, 1], [0, 8])); if (far < -.6 && !cornered) add(pol.dash * .4, () => ai.q.push([bk | I.DASH, 1]));
  if (d > 1.3 && d < 4.2) add(pol.jump, () => { ai.ja = 1; ai.q.push([I.U | fw, 4]); });
  add(pol.guard * (d < 2.4 ? 1 : .2), () => ai.q.push([bk | (rng() < .7 ? I.D : 0), 6 + rng() * 12 | 0]));
  let s = 0; for (const e of op) s += e[0]; let r = rng() * s; for (const e of op) if ((r -= e[0]) <= 0) { e[1](); break; }
  if (ai.q.length) { const q = ai.q[0]; if (--q[1] <= 0) ai.q.shift(); return q[0]; } return 0;
}
const lastA = m => m.su + ((m.hits || 1) - 1) * (m.gap || 0) + m.ac;
const busy = (g, f, k) => { const m = movesOf(f)[k]; return m.drink && f.dk >= 3 || m.proj && !m.sup && g.p.some(p => p.o === f.side && p.k === k); };
function can(g, f, k) { // sẽ hủy được trong ít khung tới?
  const T = { a: 1, da: 1, b: 2, db: 2, s1: 3, s2: 3, s3: 3, s4: 3, fb: 2, x: 4 }, a = T[f.mv], b = T[k]; if (!a || !b || k === 'x' && !fullX(f) || busy(g, f, k)) return false;
  if (a === 1 && b === 1) return f.lights < 3; if (b <= a) return false; if (a === 3) return f.contact === 1 && f.hitN >= (f.m.hits || 1); return true;
}

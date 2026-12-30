// Vòng lặp game, điều khiển và giao diện.
import * as V from './view.js';
import { CHARS } from './chars.js';
import { I, METER, isFree, FORM_X, hurtBoxes, hitBox, grabBox, pushBox, projBox, phaseOf, canCancel, total } from './engine.js';
import { mkMatch, stepMatch } from './match.js';
import { Session } from './net.js';
import { Online } from './online.js';
import { WEB, CODE_LEN, HELP } from './transport.js';
import { mkAI, think, LEVELS } from './ai.js';
import { POLICY, REPORT } from './balance.js';
import * as A from './audio.js';
const $ = id => document.getElementById(id), LV = { easy: 'Dễ', normal: 'Vừa', hard: 'Khó' };
let S = { mode: 'cpu', lv: 'normal', stage: 0, p: [0, 1] }; try { const o = JSON.parse(localStorage.getItem('vodai') || '{}'); if (o.p && CHARS[o.p[0]] && CHARS[o.p[1]] && LV[o.lv] && V.STAGES[o.stage]) S = { ...S, ...o }; } catch {}
const save = () => { try { localStorage.setItem('vodai', JSON.stringify(S)); } catch {} };
let scr = 'load', views = [], arcs = [], M = null, g = null, ai = [null, null], paused = false, ports = [], ports2 = [], pick = 0, dummy = 0, hudC = {}, formView = false, sess = null, side = 0, ended = false, ui = {};
const net = new Online(() => drawNet());

// ---------- Phím ----------
const K1 = { KeyA: I.L, KeyD: I.R, KeyW: I.U, KeyS: I.D, KeyJ: I.A, KeyK: I.B, KeyL: I.S, KeyU: I.T, KeyI: I.X, KeyO: I.F, ShiftLeft: I.DASH, Space: I.G, KeyH: I.G };
const AR = { ArrowLeft: I.L, ArrowRight: I.R, ArrowUp: I.U, ArrowDown: I.D };
const K2 = { ...AR, Numpad1: I.A, Numpad2: I.B, Numpad3: I.S, Numpad4: I.T, Numpad5: I.X, Comma: I.A, Period: I.B, Slash: I.S, Semicolon: I.T, Quote: I.X, ShiftRight: I.DASH, Numpad0: I.G, BracketLeft: I.G, Numpad6: I.F, BracketRight: I.F };
const held = new Set(), tapped = new Set(); let touch = 0; const touches = new Map();
const rd = m => { let b = 0; for (const c of held) b |= m[c] || 0; for (const c of tapped) b |= m[c] || 0; return b; };
// giữ cả trái lẫn phải thì theo phím bấm sau cùng, để đổi hướng không bị khựng
const fix = b => { if (!(b & I.L && b & I.R)) return b; let l = 0; for (const c of held) l = K1[c] & 3 || K2[c] & 3 || l; return b & ~3 | (l || 0); };
const input = i => fix(S.mode === '2p' ? rd(i ? K2 : K1) | (i ? 0 : touch) : i ? 0 : rd(K1) | rd(AR) | touch);
addEventListener('keydown', e => {
  A.unlock(); if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (scr === 'fight') { if (K1[e.code] || K2[e.code]) e.preventDefault(); if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { setPause(!paused); return; } if (!paused) { if (!e.repeat) { held.delete(e.code); held.add(e.code); tapped.add(e.code); } else if (!held.has(e.code)) held.add(e.code); } return; }
  if (e.target.tagName === 'INPUT') return; if (e.code === 'Escape' && scr !== 'menu' && scr !== 'load') return go('menu');
  if (scr === 'sel') { const mv = { ArrowLeft: -1, ArrowRight: 1, KeyA: -1, KeyD: 1 }[e.code]; if (mv && S.mode === 'net' && net.me.rdy) return; if (mv && !e.target.closest('.opts,header')) { e.preventDefault(); choose((S.p[pick] + mv + CHARS.length) % CHARS.length, false); } else if (e.code === 'Enter' && !e.target.closest('.opts,header')) { e.preventDefault(); confirmPick(); } }
});
addEventListener('keyup', e => { held.delete(e.code); if (scr === 'fight' && !paused && e.code === 'Space') e.preventDefault(); }); addEventListener('blur', () => { held.clear(); if (scr === 'fight' && !sess && M.phase === 'fight') setPause(true); });
addEventListener('pointerdown', () => A.unlock(), true);
const isTouch = matchMedia('(pointer:coarse)').matches; if (isTouch) document.body.classList.add('isT');
const PAD = [['', I.L | I.U], ['Lên', I.U], ['', I.R | I.U], ['Trái', I.L], null, ['Phải', I.R], ['', I.L | I.D], ['Xuống', I.D], ['', I.R | I.D]], BT = [['Vật', I.T], ['Lướt', I.DASH], ['Biến hình', I.F], ['Nhẹ', I.A], ['Nặng', I.B], ['Chiêu', I.S], ['Siêu', I.X], ['Đỡ', I.G]];
for (const [id, L] of [['pad', PAD], ['bt', BT]]) for (const b of L) { const e = document.createElement(b ? 'button' : 'span'); if (b) { e.textContent = b[0]; e.dataset.b = b[1]; e.setAttribute('aria-label', b[0] || 'Chéo'); } $(id).append(e); }
const tUp = () => { touch = 0; document.querySelectorAll('#touch button').forEach(b => { let h = false; for (const v of touches.values()) if (v === b) h = true; b.classList.toggle('h', h); if (h) touch |= +b.dataset.b; }); };
$('touch').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); b.releasePointerCapture?.(e.pointerId); touches.set(e.pointerId, b); tUp(); } });
addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return; const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#touch button'), o = touches.get(e.pointerId); if (b && b !== o && b.parentNode === o.parentNode) { touches.set(e.pointerId, b); tUp(); } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (touches.delete(e.pointerId)) tUp(); });

// ---------- Màn hình ----------
function go(s) {
  held.clear(); tapped.clear(); paused = false; $('pause').classList.remove('on'); for (const x of ['load', 'menu', 'sel', 'hud', 'keys', 'bal', 'net', 'moves']) $(x).classList.toggle('on', x === s); scr = s === 'hud' ? 'fight' : s; A.setHot(scr === 'fight');
  if (s !== 'sel' && s !== 'hud' && net.R) net.leave(); if (s !== 'hud') { sess = null; }
  if (s === 'net') { net.init(); mkViews(...S.p); drawNet(); } if (s === 'moves') drawMoves();
  if (s === 'menu') { mkViews(S.p[0], S.p[1]); } if (s === 'sel') { pick = 0; mkViews(...S.p); drawSel(); } if (s === 'bal') drawBal('hard'); save();
}
// mỗi đấu sĩ có sẵn hai mô hình: thường và biến hình
function mkViews(a, b) { views.flat().forEach(v => v.dispose()); arcs.forEach(v => v.dispose()); const c = [a, b]; views = c.map((ci, i) => [new V.View(ci, i && a === b), new V.View(ci, i && a === b, true)]); arcs = [new V.Arc(0xffe08a), new V.Arc(0x9ff5e6)]; showForms(formView, formView); }
function showForms(x, y) { [x, y].forEach((f, i) => views[i].forEach((v, k) => { const on = k === (f ? 1 : 0); if (on && !v.root.visible) v.yaw = views[i][1 - k].yaw; v.root.visible = on; })); }
const vw = i => views[i][g && scr === 'fight' ? g.f[i].form : formView ? 1 : 0];
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || scr === 'load') return; if (scr !== 'fight') A.sfx('ui'); if (b.dataset.go) go(b.dataset.go); if (b.dataset.mode) { S.mode = b.dataset.mode; if (S.mode === 'net') go('net'); else go('sel'); } });

const KEYN = ['Chiêu', '→ Chiêu', '↓ Chiêu', '↑ Chiêu', 'Trên không, Chiêu', 'Siêu chiêu'];
const list = names => names.map((n, i) => `<li><span>${n}</span><b>${KEYN[i]}</b></li>`).join('');
function info(el, c, who) { const f = formView ? c.form : c; el.innerHTML = `<div style="font-size:13px">${who}</div><div class="d">${f.name}</div><b>${formView ? 'Biến hình của ' + c.name : c.role}</b><p>${formView ? '' : c.desc}</p><ol>${list(f.names)}</ol>`; }
function drawSel() {
  const on = S.mode === 'net', op = net.opp, foe = on ? (op ? 'Đối thủ' : 'Đang chờ người vào phòng') : S.mode === '2p' ? 'Người 2' : S.mode === 'train' ? 'Hình nộm' : 'Máy';
  $('st').textContent = on ? `Phòng ${net.code.toUpperCase()}` : pick ? `Chọn tướng cho: ${foe}` : S.mode === '2p' ? 'Người 1 chọn tướng' : 'Chọn tướng của bạn';
  if (on && op && Number.isInteger(op.c) && CHARS[op.c] && op.c !== S.p[1]) { S.p[1] = op.c; mkViews(...S.p); }
  info($('i1'), CHARS[S.p[0]], S.mode === '2p' ? 'Người 1' : 'Bạn'); info($('i2'), CHARS[S.p[1]], foe + (on && op?.rdy ? ', đã sẵn sàng' : '')); $('i2').style.opacity = on && !op ? .55 : 1;
  const html = CHARS.map((c, i) => `<button class="pc ${S.p[0] === i ? 'p1' : ''} ${S.p[1] === i && (!on || op) ? 'p2' : ''}" data-c="${i}" aria-label="${c.name}, ${c.role}"><img src="${(formView ? ports2 : ports)[i]}" alt=""><span>${formView ? c.form.name : c.name}</span></button>`).join(''); if (ui.grid !== html) { ui.grid = html; const fo = document.activeElement?.dataset?.c; $('grid').innerHTML = html; if (fo) $('grid').children[fo].focus({ preventScroll: true }); }
  $('lvs').innerHTML = S.mode === 'cpu' ? Object.keys(LV).map(k => `<button class="btn" data-lv="${k}" aria-pressed="${S.lv === k}">${LV[k]}</button>`).join('') : ''; $('stg').textContent = 'Sân: ' + V.STAGES[S.stage].n; $('stg').hidden = on && net.role === 'g'; $('fv').textContent = formView ? 'Xem dạng thường' : 'Xem biến hình';
  $('go').textContent = on ? (net.me.rdy ? 'Bỏ sẵn sàng' : 'Sẵn sàng') : pick ? 'Vào trận' : 'Tiếp'; $('go').disabled = on && !op;
  $('cp').hidden = !WEB || !on || !!op; $('nst').textContent = !on ? '' : !op ? net.role === 'g' ? 'Đang tìm phòng...' : 'Gửi mã phòng cho bạn của bạn' : `Độ trễ ${Math.round(net.rtt)} ms` + (net.me.rdy && !op.rdy ? ', chờ đối thủ sẵn sàng' : '');
}
function choose(i, adv) { S.p[pick] = i; mkViews(...S.p); if (S.mode === 'net') net.ready(i, S.stage, false); drawSel(); if (adv) $('grid').children[i].focus({ preventScroll: true }); }
function confirmPick() { A.sfx('ok'); if (S.mode === 'net') { if (net.opp) net.ready(S.p[0], S.stage, !net.me.rdy); return; } if (!pick) { pick = 1; drawSel(); } else startMatch(); }
$('grid').onclick = e => { const b = e.target.closest('[data-c]'); if (b) choose(+b.dataset.c, true); };
$('lvs').onclick = e => { const b = e.target.closest('[data-lv]'); if (b) { S.lv = b.dataset.lv; drawSel(); } };
$('stg').onclick = () => { S.stage = (S.stage + 1) % V.STAGES.length; V.setStage(S.stage); if (S.mode === 'net') net.ready(S.p[0], S.stage, false); drawSel(); }; $('fv').onclick = () => { formView = !formView; showForms(formView, formView); drawSel(); }; $('rnd').onclick = () => choose(Math.random() * CHARS.length | 0, true); $('go').onclick = confirmPick;

// ---------- Online ----------
let invite = WEB && new RegExp(`^#[a-z0-9]{${CODE_LEN}}$`, 'i').test(location.hash) ? location.hash.slice(1) : ''; // mở link mời thì vào thẳng phòng
$('ncode').maxLength = CODE_LEN; if (WEB) { $('nl').hidden = $('nlh').hidden = true; $('ntxt').textContent = 'Một người tạo phòng và gửi mã hoặc link mời cho người kia. Không cần tài khoản.'; }
addEventListener('hashchange', () => { if (WEB && /^#[a-z0-9]{6}$/i.test(location.hash) && scr !== 'fight' && net.code !== location.hash.slice(1).toLowerCase()) { invite = location.hash.slice(1); if (net.R) net.leave(); S.mode = 'net'; go('net'); } });
const link = () => /^http/.test(location.protocol) ? location.href.split('#')[0] + '#' + net.code.toUpperCase() : net.code.toUpperCase();
$('cp').onclick = async e => { const b = e.currentTarget, t = link(); try { await navigator.clipboard.writeText(t); b.textContent = 'Đã sao chép'; } catch { b.textContent = net.code.toUpperCase(); } setTimeout(() => { b.textContent = CP; }, 1800); };
const CP = /^http/.test(location.protocol) ? 'Sao chép link mời' : 'Sao chép mã phòng'; $('cp').textContent = CP;
function drawNet() {
  if (scr === 'sel' && S.mode === 'net') { if (net.status !== 'room') return go('net'); return drawSel(); }
  if (scr !== 'net') return; if (net.status === 'room') { formView = false; go('sel'); net.ready(S.p[0], S.stage, false); return; }
  const ok = net.status === 'lobby'; if (ok && invite) { const c = invite; invite = ''; net.join(c); return; } $('ns').textContent = net.err || (ok ? '' : net.status === 'load' ? 'Đang kết nối...' : HELP);
  $('nc').disabled = $('nj').disabled = !ok; const L = net.rooms.slice(0, 8), h = L.length ? L.map(c => `<button class="btn" data-room="${c}">Vào phòng ${c.toUpperCase()}</button>`).join('') : ok ? '<span>Chưa có phòng nào đang chờ.</span>' : ''; if (ui.rooms !== h) { ui.rooms = h; $('nl').innerHTML = h; }
}
$('nc').onclick = () => net.create(); $('nf').onsubmit = e => { e.preventDefault(); net.join($('ncode').value); }; $('nl').onclick = e => { const b = e.target.closest('[data-room]'); if (b) net.join(b.dataset.room); };
net.onStart = (st, sd) => { side = sd; S.stage = st.stage; V.setStage(st.stage); const m = mkMatch(st.c[0], st.c[1]); m.g.f[0].motion = m.g.f[1].motion = true; setup(m); sess = new Session(m, sd, st.d); };
net.onPacket = k => sess?.recv(k);
net.onLost = (msg, was) => { if (was && scr === 'fight' && !ended) { sess = null; ended = true; $('pt').textContent = msg; $('ps').textContent = ''; $('p0').hidden = $('p1').hidden = $('p2').hidden = true; $('pause').classList.add('on'); paused = true; } else if (scr === 'sel') go('net'); };

// ---------- Trận đấu ----------
const seenEv = new Map();
function setup(m) { M = m; g = m.g; ended = false; ui = {}; seenEv.clear(); formView = false; go('hud'); mkViews(m.c[0], m.c[1]); hudC = {}; $('tr').style.display = m.train ? 'flex' : 'none'; $('lab').hidden = !m.train || !show; bar = []; $('wait').classList.remove('v'); document.activeElement?.blur?.(); for (const i of [0, 1]) $('n' + (i + 1)).textContent = CHARS[m.c[i]].name + (sess !== null || S.mode === 'net' ? (i === side ? ' (bạn)' : '') : ''); }
function startMatch() { side = 0; const m = mkMatch(S.p[0], S.p[1], S.mode === 'train'); m.g.f[0].motion = true; m.g.f[1].motion = S.mode === '2p'; m.g.dummy = m.train; ai = [null, S.mode === 'cpu' ? mkAI(POLICY[S.p[1]], LEVELS[S.lv], Math.random) : null]; setup(m); if (m.train) { m.phase = 'fight'; m.g.f[0].meter = METER; setDummy(dummy); } }
const DM = ['Đứng yên', 'Luôn đỡ đòn', 'Nhảy liên tục', 'Đánh lại', 'Đánh đều để tập parry']; function setDummy(n) { dummy = n; $('dm').textContent = 'Hình nộm: ' + DM[n]; ai[1] = n === 3 ? mkAI(POLICY[S.p[1]], LEVELS.normal, Math.random) : null; }
$('dm').onclick = e => { setDummy((dummy + 1) % 5); e.currentTarget.blur(); }; $('rs').onclick = e => { startMatch(); e.currentTarget.blur(); };
let annT; function ann(t, ms) { const a = $('ann'); a.textContent = t; a.classList.remove('v'); void a.offsetWidth; a.classList.add('v'); clearTimeout(annT); annT = setTimeout(() => a.classList.remove('v'), ms); }
let banT; function banner(f, t) { const b = $('ban'); const c = CHARS[M.c[f]]; b.textContent = t || (g.f[f].form ? c.form : c).names[5]; b.className = 'd v' + (f ? ' r' : ''); clearTimeout(banT); banT = setTimeout(() => b.classList.remove('v'), 900); }
function setPause(p) {
  if (scr !== 'fight') return; paused = p; held.clear(); $('pause').classList.toggle('on', p); if (!p) return; const on = S.mode === 'net';
  if (!ended) $('pt').textContent = on ? 'Trận vẫn đang chạy' : 'Tạm dừng'; $('p0').hidden = ended; $('p1').hidden = on && !ended; $('p2').hidden = on && !ended; $('p2').textContent = on ? 'Về phòng' : 'Chọn tướng khác'; $('p3').textContent = on ? 'Rời phòng' : 'Về màn hình chính';
  const i = on ? side : 0, c = CHARS[M.c[i]]; $('pm').innerHTML = `<ul>${list(g.f[i].form ? c.form.names : c.names)}<li><span>Biến hình: ${c.form.name}</span><b>Đầy nộ, phím O</b></li><li><span>Parry</span><b>Bấm Đỡ ngay khi đòn chạm</b></li><li><span>Đứng dậy nhanh</span><b>Nhảy, Lướt hoặc Nặng khi gục</b></li></ul>`;
  $('snd').textContent = 'Âm thanh: ' + (A.isOn() ? 'bật' : 'tắt'); $('ps').textContent = ''; (ended ? $('p1') : $('p0')).focus();
}
const back = r => { if (!net.R) { sess = null; return go('net'); } net.end(); S.p = [M.c[side], M.c[1 - side]]; sess = null; go('sel'); net.ready(S.p[0], S.stage, r); };
$('pz').onclick = e => { e.currentTarget.blur(); setPause(true); }; $('p0').onclick = () => setPause(false); $('p1').onclick = () => S.mode === 'net' ? back(true) : startMatch(); $('p2').onclick = () => S.mode === 'net' ? back(false) : go('sel'); $('p3').onclick = () => { if (net.R) net.leave(); go('menu'); }; $('snd').onclick = () => { A.toggle(); $('snd').textContent = 'Âm thanh: ' + (A.isOn() ? 'bật' : 'tắt'); };

// ---------- HUD ----------
// thông báo suy ra từ trạng thái trận, nên tua lại cũng không bị sai
function uiSync() {
  const w = M.wins.join(), key = M.round + M.phase; if (ui.w !== w) { ui.w = w; for (const i of [0, 1]) $('w' + (i + 1)).innerHTML = M.train ? '' : [0, 1].map(k => `<i class="w ${M.wins[i] > k ? 'y' : ''}"></i>`).join(''); }
  if (ui.key === key) { if (M.phase === 'done' && !ended && (!sess || M.pt > 20)) finish(); return; } ui.key = key;
  if (M.phase === 'intro') { views.flat().forEach(v => { v.yaw = null; }); V.camReset(); ann(M.wins[0] === 1 && M.wins[1] === 1 ? 'Hiệp cuối' : 'Hiệp ' + M.round, 1000); A.sfx('gong'); hudC = {}; }
  else if (M.phase === 'fight') ann(M.train ? 'Luyện tập' : 'Đấu', 600);
  else if (M.phase === 'ko') { const to = g.time <= 0 && g.f[0].hp > 0 && g.f[1].hp > 0; ann(to ? 'Hết giờ' : 'Hạ gục', 1400); A.sfx(to ? 'gong' : 'ko'); V.shake(.9); }
}
function finish() { ended = true; const d = M.wins[0] === M.wins[1], w = M.wins[0] > M.wins[1] ? 0 : 1; $('pt').textContent = d ? 'Hòa' : S.mode === '2p' ? `Người ${w + 1} thắng` : w === side ? 'Bạn thắng' : 'Bạn thua'; setPause(true); }
const ghost = [1, 1], cbT = [0, 0];
function hud(dt) {
  for (const i of [0, 1]) { const f = g.f[i], h = f.hp / f.max, el = $('h' + (i + 1)); if (!(f.combo && (f.st === 'hit' || f.st === 'air' || f.st === 'thrown'))) ghost[i] += (h - ghost[i]) * Math.min(1, dt * 6); if (ghost[i] < h) ghost[i] = h;
    el.lastChild.style.transform = `scaleX(${h})`; el.firstChild.style.transform = `scaleX(${ghost[i]})`; el.classList.toggle('lowhp', h < .25);
    const m = $('m' + (i + 1)), full = f.form ? 2 + (f.meter >= FORM_X) : f.meter >= METER ? 1 : 0; m.classList.toggle('fm', !!f.form); m.lastChild.firstChild.style.transform = `scaleX(${f.meter / METER})`; if (hudC['m' + i] !== full) { hudC['m' + i] = full; m.classList.toggle('full', full === 1); m.firstChild.textContent = f.form ? CHARS[M.c[i]].form.name + (full === 3 ? ', siêu chiêu sẵn sàng' : '') : full ? 'Biến hình hoặc siêu chiêu' : 'Nộ'; }
    if (cbT[i] > 0 && (cbT[i] -= dt) <= 0) $('c' + (i + 1)).classList.remove('v'); }
  const t = g.dummy ? '∞' : Math.ceil(g.time / 60); if (hudC.t !== t) { hudC.t = t; $('tm').textContent = t; }
}
const KC = { fire: 0xffa040, ice: 0x9fe8ff, bolt: 0xfff0c0, wave: 0xffd45a, skull: 0x8fd8ff, bone: 0xefe6c8, meteor: 0xff8a2a };
const note = (i, a, b) => { const e = $('c' + (i + 1)); e.innerHTML = `${a}<small>${b}</small>`; e.classList.add('v'); cbT[i] = 1.1; };
function events(f) {
  let evs = g.ev; if (f !== undefined) { let s = seenEv.get(f); if (!s) { seenEv.set(f, s = new Set()); seenEv.delete(f - 40); } evs = evs.filter(e => { const k = e.e + e.f + (e.k || e.kind || ''); if (s.has(k)) return false; s.add(k); return true; }); }
  for (const e of evs) {
    if (e.e === 'hit') { const v = vw(e.f), c = e.sup ? 0xffb52e : 0xfff2c4; v.flash = 1; v.shake = e.sup || e.heavy ? .26 : .17; V.puff('star', e.x, e.y, c, e.heavy ? 1.3 : .85, .14, { grow: .5 }); V.puff('ring', e.x, e.y, c, e.heavy ? .8 : .5, .2, { grow: 1.8 }); V.spark(e.x, e.y, e.dir || 1, e.counter ? 0xff6a3a : c, e.multi ? 4 : e.heavy ? 14 : 7, e.multi ? .7 : e.heavy ? 1.25 : .9); V.shake(e.multi ? .1 : Math.min(.6, .14 + e.dmg / 260 + (e.counter ? .12 : 0))); A.sfx('hit', e.heavy);
      const o = 1 - e.f, b = $('c' + (o + 1)); if (e.combo > 1 || e.counter) { b.innerHTML = e.combo > 1 ? `${e.combo} đòn<small>${e.cdmg} sát thương</small>` : 'Phản công<small>+20% sát thương</small>'; b.classList.add('v'); cbT[o] = 1.3; } }
    else if (e.e === 'block' || e.e === 'armor') { V.puff('ring', e.x, e.y, e.e === 'armor' ? 0xffb52e : 0x8fe8ff, .7, .2, { grow: 1.2 }); V.spark(e.x, e.y, -(e.dir || 1), 0xbff4ff, 6, .7); V.shake(.1); A.sfx('block'); if (e.e === 'armor') vw(e.f).flash = .7; }
    else if (e.e === 'move') { if (e.k !== 't') A.sfx('swing'); } else if (e.e === 'shot') A.sfx({ bolt: 'bolt', rain: 'bolt', star: 'bolt', axe: 'swing', chi: 'fire', thunder: 'beam', orb: 'ghost', dragon: 'fire', sickle: 'swing', spear: 'bolt', beam: 'beam', holy: 'ice', hand: 'ghost', rune: 'ok', tomb: 'fall', ice: 'ice', bone: 'ice', skull: 'ghost', wave: 'swing' }[e.kind] || 'fire');
    else if (e.e === 'super') { banner(e.f); A.sfx('super'); const f = g.f[e.f]; V.puff('star', f.x, f.y + 1.2, 0xffc53d, 3.2, .45, { z: -.8, grow: .8 }); V.burst(f.x, f.y + 1.2, 0xffe08a, 12, 9); }
    else if (e.e === 'parry') { vw(e.f).fc = 0x4fd8ff; vw(e.f).flash = 1.2; V.puff('star', e.x, e.y, 0x9ff0ff, 1.9, .28, { grow: .5 }); V.puff('ring', e.x, e.y, 0xffffff, 1, .35, { grow: 2.4 }); V.burst(e.x, e.y, 0x9ff0ff, 12, 9); V.shake(.12); A.sfx('parry'); note(e.f, 'Parry', 'Đối thủ khựng lại'); }
    else if (e.e === 'form') { const f = g.f[e.f], col = CHARS[M.c[e.f]].form.color; banner(e.f, CHARS[M.c[e.f]].form.name); A.sfx('form'); V.shake(.45); V.puff('star', f.x, f.y + 1.2, col, 4.5, .7, { z: -.8, grow: .9 }); for (let k = 0; k < 3; k++) V.puff('ring', f.x, f.y + 1.1, k ? col : 0xffffff, 1.2 + k * .8, .5 + k * .12, { grow: 3 }); V.burst(f.x, f.y + 1.2, col, 18, 11); vw(e.f).flash = 1; }
    else if (e.e === 'unform') { const f = g.f[e.f]; for (let k = 0; k < 6; k++) V.puff('puff', f.x + (Math.random() - .5), .3 + k * .3, 0xe8d3b0, .9, .4, { vy: 1 }); A.sfx('ghost'); }
    else if (e.e === 'ctr') { V.puff('star', e.x, e.y, 0xffffff, 2.2, .3); V.puff('ring', g.f[e.f].x, 1.1, 0x9ff0ff, 1.4, .35, { grow: 2.6 }); A.sfx('parry'); note(e.f, 'Phản chiêu', 'Đọc trúng đòn'); }
    else if (e.e === 'slam') { const f = g.f[e.f]; for (const s of [-1, 1]) V.puff('puff', f.x + s * .6, .2, 0xe8d3b0, 1.1, .4, { vx: s * 2.5, vy: .6 }); V.shake(.2); A.sfx('fall'); }
    else if (e.e === 'dodge') A.sfx('swing');
    else if (e.e === 'wake') { const f = g.f[e.f]; V.puff('ring', f.x, .5, 0xffffff, .8, .22, { grow: 1.8 }); for (const s of [-1, 1]) V.puff('puff', f.x + s * .3, .15, 0xe8d3b0, .7, .3, { vx: s * 1.4, vy: .4 }); A.sfx('jump'); if (e.k === 3) A.sfx('swing'); }
    else if (e.e === 'dodged') { V.puff('ring', e.x, e.y, 0x8fe8ff, 1, .3, { grow: 2.2 }); V.burst(e.x, e.y, 0x8fe8ff, 7, 6); A.sfx('jump'); note(e.f, 'Né', 'Đòn xuyên qua người'); }
    else if (e.e === 'dash') { const f = g.f[e.f]; V.puff('ring', f.x, f.y + .9, 0xffffff, .8, .2, { grow: 1.6 }); A.sfx('jump'); }
    else if (e.e === 'gc') { V.puff('ring', g.f[e.f].x, 1.1, 0xffc53d, 1.2, .3, { grow: 1.8 }); A.sfx('ok'); note(e.f, 'Phản đòn', 'Tốn nửa thanh nộ'); }
    else if (e.e === 'push') { V.puff('ring', e.x, 1.1, 0x8fe8ff, 1.2, .3, { grow: 2.2 }); V.burst(e.x, 1.1, 0x8fe8ff, 8, 7); A.sfx('block'); note(e.f, 'Đẩy lùi', 'Tốn 1/4 thanh nộ'); }
    else if (e.e === 'fall') { const f = g.f[e.f]; for (const s of [-1, 1]) V.puff('puff', f.x + s * .5, .2, 0xe8d3b0, .9, .4, { vx: s * 1.6, vy: .5 }); V.shake(.12); A.sfx('fall'); }
    else if (e.e === 'jump') { const f = g.f[e.f]; V.puff('puff', f.x, .1, 0xe8d3b0, .7, .3); A.sfx('jump'); }
    else if (e.e === 'tele') { for (const x of [e.x, e.nx]) for (let k = 0; k < 4; k++) V.puff('puff', x + (Math.random() - .5) * .7, .5 + k * .4, 0x2b4a4a, 1, .4, { vy: .8 }); A.sfx('ghost'); }
    else if (e.e === 'clash') { V.puff('star', e.x, e.y, 0xffffff, 1.4, .2); V.burst(e.x, e.y, 0xffffff, 6, 5); A.sfx('block'); }
    else if (e.e === 'tech') { V.puff('ring', e.x, 1.2, 0xffffff, 1, .25, { grow: 1.6 }); A.sfx('block'); } else if (e.e === 'grab') A.sfx('grab');
    else if (e.e === 'heal') { const f = g.f[e.f]; for (let k = 0; k < 6; k++) V.puff('glow', f.x + (Math.random() - .5), .4 + Math.random(), 0x7dffb0, .4, .6, { vy: 1.5, add: 1 }); }
  }
  for (const f of g.f) { const m = f.m; if (f.st !== 'move' || !m) continue; if (m.quake && f.t === m.su && ui['q' + f.side] !== f.uid) { ui['q' + f.side] = f.uid; V.shake(.5); for (let k = 1; k < 6; k++) V.puff('puff', f.x + f.dir * k * .6, .3 + k * .05, 0xc98a5a, 1.2, .5, { vy: 2.4 }); V.puff('ring', f.x + f.dir * 1.3, .3, 0xffb52e, 2, .3, { grow: 1.5 }); } if (m.burst && f.t >= m.su && f.t < m.su + m.ac && f.t % 2) for (const s of [-1, 1]) V.puff('glow', f.x + s * (.4 + Math.random()), f.y + .4 + Math.random() * 1.6, f.form ? CHARS[M.c[f.side]].form.color : m.burst === 2 ? 0xe8d3b0 : 0xff6a1f, 1.2, .3, { vy: 2.5, vx: s * 2, add: 1 }); if (m.heal && f.t >= m.su && f.t < m.su + m.ac) V.puff('glow', f.x + f.dir * (.5 + Math.random() * m.reach), 1 + (Math.random() - .5) * .5, 0x6fc8ff, .8, .25, { vx: -f.dir * 3, add: 1 }); if (m.breath && f.t >= m.su - 2 && f.t < m.su + ((m.hits || 1) - 1) * (m.gap || 0) + m.ac && !g.stop) for (let k = 0; k < 2; k++) V.puff('glow', f.x + f.dir * .6, 1.35, f.form ? 0x5fd0ff : k ? 0xff7a1f : 0xffd04a, .8, .3, { vx: f.dir * m.reach * (3 + Math.random() * 3), vy: (Math.random() - .5) * 2, grow: 1.4, add: 1 }); if (m.drink && f.t === m.su && !g.stop) note(f.side, 'Nốc rượu', `Hồi ${m.drink[0]} máu`); if (m.armor && f.t < m.su + m.ac && f.t % 3 === 0) V.puff('puff', f.x - f.dir * .4, .15, 0xe8d3b0, .6, .3); }
}
let dTick = 0; const dummyIn = () => { if (dummy === 4) { dTick++; const f = g.f[1], o = g.f[0], far = Math.abs(o.x - f.x) > 1.25; if (!isFree(f)) return 0; if (far) return o.x > f.x ? I.R : I.L; return dTick % 80 === 0 ? I.B : 0; } const f = g.f[1], o = g.f[0]; if (dummy === 1) return (o.x < f.x ? I.R : I.L) * (o.st === 'move' || f.st === 'block' || g.p.length ? 1 : 0) | (o.m && o.m.guard === 'low' || g.p.some(p => p.m.low) ? I.D : 0); if (dummy === 2) return isFree(f) ? I.U : 0; return 0; };
// ---------- Phòng thí nghiệm: khung va chạm và thước khung hình ----------
let show = false; const PH = { su: '#35c46a', ac: '#ff3b30', re: '#3f7fe0', stun: '#ffc53d', mv: '#8d6f73', free: '#3a1a1d', inv: '#4fd8ff', can: '#ff8ad8' };
let bar = [], idle = 99, adv = [0, 0], moveInfo = '';
const boxList = () => { const L = []; for (const f of g.f) { L.push(['push', pushBox(f)]); for (const h of hurtBoxes(f)) L.push([f.inv > 0 ? 'inv' : 'hurt', h]); const a = hitBox(f), b = grabBox(f); if (a) L.push(['hit', a]); if (b) L.push(['grab', b]); } for (const p of g.p) { const b = projBox(p); if (b) L.push(['hit', b]); } return L; };
function meterTick() {
  if (!show || g.stop > 0 || g.freeze > 0) return; const [a, b] = g.f, A = phaseOf(a), B = phaseOf(b), act = q => q !== 'free' && q !== 'mv';
  if (act(A) || act(B)) { if (idle > 20) { bar = []; adv = [0, 0]; } idle = 0; } else idle++;
  if (act(A)) adv[0] = bar.length + 1; if (act(B)) adv[1] = bar.length + 1;
  if (a.st === 'move') { const m = a.m, n = (m.hits || m.shots || 1), gap = (n - 1) * (m.gap || 0); moveInfo = `Khởi động ${m.su}, hiệu lực ${m.ac + gap}, hồi ${m.re}`; }
  if (idle < 3 && bar.length < 90) bar.push([A, B, a.inv > 0 && a.st === 'move', a.st === 'move' && a.contact && ['b', 's1', 'x', 'jb'].some(k => (a.meter >= METER || k !== 'x') && canCancel(g, a, k))]); if (idle < 5) drawMeter();
}
function drawMeter() {
  const c = $('fm'), x = c.getContext('2d'), n = Math.max(60, bar.length), w = c.width / n; x.clearRect(0, 0, c.width, c.height); x.fillStyle = '#2a0a0ce0'; x.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < n; i++) for (const k of [0, 1]) { const q = bar[i]; x.fillStyle = PH[q ? q[k] : 'free']; x.fillRect(i * w + 1, k * 26 + 3, w - 2, 20); if (q && !k && q[2]) { x.fillStyle = PH.inv; x.fillRect(i * w + 1, 3, w - 2, 5); } if (q && !k && q[3]) { x.fillStyle = PH.can; x.fillRect(i * w + 1, 18, w - 2, 5); } }
  const d = adv[1] - adv[0], both = adv[0] && adv[1] && idle > 2; $('fi').textContent = moveInfo + (both ? `. Lợi thế ${d > 0 ? '+' : ''}${d} khung` : '');
}
$('bxs').onclick = e => { show = !show; bar = []; $('lab').hidden = !show; e.currentTarget.textContent = show ? 'Ẩn khung va chạm' : 'Hiện khung va chạm'; e.currentTarget.blur(); if (show) drawMeter(); };
let sendN = 0;
function tick() {
  if (sess) { // online: hai máy tự tính, chỉ trao đổi nút bấm
    const bits = paused ? 0 : input(0); if (sess.tick(bits, (f, m) => { M = m; g = m.g; events(f); })) tapped.clear(); M = sess.M; g = M.g;
    if (++sendN % 2 === 0) net.send(sess.packet()); $('wait').classList.toggle('v', sess.stalled > 25);
    if (sess.desync) return net.lost('Hai máy bị lệch dữ liệu. Hãy vào lại phòng.'); if (net.stale()) return net.lost('Mất kết nối với đối thủ.'); uiSync(); return;
  }
  let a = 0, b = 0; if (M.phase === 'fight') { a = ai[0] ? think(ai[0], g, 0) : input(0); b = ai[1] ? think(ai[1], g, 1) : S.mode === '2p' ? input(1) : M.train ? dummyIn() : 0; }
  tapped.clear(); if (M.phase === 'done') { uiSync(); return; } stepMatch(M, a, b); g = M.g; events(); uiSync();
  if (M.train) { const f = g.f[1], p = g.f[0]; p.meter = METER; if (isFree(f)) f.hp = Math.min(f.max, f.hp + 12); p.hp = Math.min(p.max, p.hp + 1); }
}
let last = 0, acc = 0, time = 0;
// Luật chạy 60 khung/giây cố định; hình vẽ nội suy giữa hai khung, nên màn 75, 120, 144 Hz vẫn mượt
const snap = [{}, {}], pSnap = new Map(); let snapG = null;
const keep = () => { snapG = g; g.f.forEach((f, i) => { const s = snap[i]; s.x = f.x; s.y = f.y; s.t = f.t; s.u = f.uid; s.st = f.st; }); pSnap.clear(); for (const p of g.p) pSnap.set(p.id, [p.x, p.y]); };
const mix = (a, b, k) => Math.abs(b - a) > .7 ? b : a + (b - a) * k; // dịch chuyển tức thời thì không nội suy
const smooth = k => [g.f.map((f, i) => { const s = snap[i]; if (snapG !== g) return f; const r = Object.create(f); r.x = mix(s.x, f.x, k); r.y = mix(s.y, f.y, k); r.tf = s.st === f.st && s.u === f.uid && f.t >= s.t ? s.t + (f.t - s.t) * k : f.t; return r; }), g.p.map(p => { const s = pSnap.get(p.id); if (!s || snapG !== g) return p; const r = Object.create(p); r.x = mix(s[0], p.x, k); r.y = mix(s[1], p.y, k); return r; })];
const pose = (x, dir) => ({ x, y: 0, dir, st: 'idle', t: 0, m: null, inv: 0, crouch: false });
export function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; time += dt;
  if (scr === 'fight' && g) {
    if (!paused || sess) { acc += dt * (!sess && M.phase === 'ko' && M.pt < 50 ? .4 : 1); let n = 0; while (acc >= 1 / 60 && n++ < 5) { acc -= 1 / 60; keep(); tick(); if (scr !== 'fight') break; if (M.train) meterTick(); } if (n >= 5) acc = 0; } if (scr !== 'fight') return;
    showForms(g.f[0].form, g.f[1].form); const over = M.phase === 'ko' && M.pt > 45 || M.phase === 'done', st = paused && !sess ? 0 : g.stop > 0 || g.freeze > 0 ? dt * .05 : dt; const [rf, rp] = smooth(Math.min(1, acc * 60)); views.forEach((p, i) => { const v = p[g.f[i].form]; if (!paused) v.shake = Math.max(0, v.shake - dt); v.update(rf[i], st || 1e-4, over && M.winner === i); arcs[i].update(rf[i]); }); V.projs(rp, st); hud(dt); V.boxes(M.train && show ? boxList() : []);
    const z = g.freeze > 0 ? g.f[g.f[0].m && (g.f[0].mv === 'x' || g.f[0].mv === 'tf') && g.f[0].t === 0 ? 0 : 1] : null; V.camera3(rf[0], rf[1], dt, z); V.sun.intensity = V.STAGES[S.stage].si * (z ? .35 : 1); V.hemi.intensity = z ? .7 : 1.6;
  } else if (views.length) {
    V.boxes([]); const port = innerWidth < innerHeight, asp = innerWidth / innerHeight; V.projs([], dt); arcs.forEach(a => { a.m.visible = false; });
    if (scr === 'sel') { const w = port ? .85 : Math.min(1.15, asp * .65); vw(0).update(pose(-w, 1), dt); vw(1).update(pose(w, -1), dt); vw(0).root.rotation.y = .5; vw(1).root.rotation.y = -.5; V.camPose(0, 1.5, port ? 12 : 9.6, port ? .7 : .75); }
    else { const c = port ? 0 : 1.7; vw(0).update(pose(c - 1.05 * (port ? .8 : 1), 1), dt); vw(1).update(pose(c + 1.15 * (port ? .8 : 1), -1), dt); vw(0).root.rotation.y = .45; vw(1).root.rotation.y = -.45; V.camPose(port ? 0 : .4 + Math.sin(time * .25) * .12, 1.5, port ? 13 : 8.4, port ? -.6 : 1.35); }
    V.sun.intensity = V.STAGES[S.stage].si; V.hemi.intensity = 1.6;
  }
  V.fxTick(paused ? 0 : dt); V.stageTick(time); if (scr !== 'load') V.draw();
}
function drawBal(k) {
  const M = REPORT[k], avg = M.map((r, i) => (r.reduce((a, b) => a + b) - 50) / (CHARS.length - 1)), dev = Math.max(...avg.map(a => Math.abs(a - 50))); let far = 0; M.forEach((r, i) => r.forEach((x, j) => { if (i !== j) far = Math.max(far, x); }));
  $('bl').innerHTML = Object.keys(LV).map(q => `<button class="btn" data-q="${q}" aria-pressed="${q === k}">Máy ${LV[q].toLowerCase()}</button>`).join('');
  $('bs').textContent = `Ở mức này, tỷ lệ thắng chung của mỗi tướng nằm trong khoảng ${Math.min(...avg).toFixed(1)}% đến ${Math.max(...avg).toFixed(1)}%. Cặp chênh nhất là ${far.toFixed(0)}–${(100 - far).toFixed(0)}. Mỗi cặp đã đấu thử ${REPORT.n} hiệp.`;
  const col = x => { const t = Math.min(1, Math.abs(x - 50) / 22); return `background:color-mix(in srgb,${x >= 50 ? '#1f9e8c' : '#c8362f'} ${Math.round(12 + t * 88)}%,#4a2a2a)`; };
  $('mx').innerHTML = `<thead><tr><th class="name">Tướng</th><th>Chung</th>${CHARS.map((c, i) => `<th><img src="${ports[i]}" alt="${c.name}"></th>`).join('')}</tr></thead><tbody>${M.map((r, i) => `<tr><th class="name">${CHARS[i].name}</th><td><b>${avg[i].toFixed(1)}</b></td>${r.map((x, j) => i === j ? '<td></td>' : `<td style="${col(x)}">${x.toFixed(0)}</td>`).join('')}</tr>`).join('')}</tbody>`;
}
$('bl').onclick = e => { const b = e.target.closest('[data-q]'); if (b) drawBal(b.dataset.q); };
$('kt').tBodies[0].innerHTML = [['Di chuyển', 'A D|← → (chơi một mình)', '← →'], ['Nhảy, ngồi', 'W S', '↑ ↓'], ['Đứng dậy nhanh khi gục', 'W tại chỗ|Shift để lăn|K để đá', '↑ tại chỗ|Shift phải để lăn|Số 2 để đá'], ['Lướt để né', 'Bấm hướng hai lần|Shift trái', 'Bấm hướng hai lần|Shift phải'], ['Đánh nhẹ', 'J', 'Số 1|,'], ['Đánh nặng', 'K', 'Số 2|.'], ['Chiêu', 'L', 'Số 3|/'], ['Đỡ (giữ), parry (bấm đúng lúc)', 'Phím cách|H', 'Số 0|['], ['Vật', 'U', 'Số 4|;'], ['Siêu chiêu', 'I', "Số 5|'"], ['Biến hình', 'O', 'Số 6|]'], ['Tạm dừng', 'Esc|P', 'Esc|P']].map(r => `<tr><td class="name">${r[0]}</td>${r.slice(1).map(c => `<td>${c.split('|').map(x => `<kbd>${x}</kbd>`).join(' hoặc ')}</td>`).join('')}</tr>`).join('');

// Bảng chiêu đủ các tướng
const frames = (c, form) => { const M = form ? c.moves2 : c.moves, F = form ? c.form : c, ks = [...(form ? [] : [['a', 'Đánh nhẹ', 'Nhẹ'], ['b', 'Đánh nặng', 'Nặng'], ['fb', 'Đòn riêng', '→ Nặng'], ['da', 'Đá thấp', '↓ Nhẹ'], ['db', 'Quét chân', '↓ Nặng']]), ...['s1', 's2', 's3', 's4', 'as', 'x'].map((k, i) => [k, F.names[i], KEYN[i]])], pw = c.pow * (form ? c.fpow : 1), sg = v => (v > 0 ? '+' : '') + v;
  return ks.map(([k, n, key]) => { const m = M[k], q = m.hits || m.shots || 1, gap = (q - 1) * (m.gap || 0), d = Math.round((m.proj ? m.proj.dmg * (m.proj.n || 1) : m.dmg) * q * pw); return `<li><span>${n}<small>${m.dive ? `Khởi động ${m.su}, lao tới khi chạm đất` : `Khởi động ${m.su}, hiệu lực ${m.ac + gap}, hồi ${m.re}`}${d ? `, sát thương ${d}` : ''}${m.proj || m.air || m.grab || !m.dmg || m.ctr ? '' : m.kd || m.launch ? `, trúng: ngã, bị đỡ: ${sg(m.advB)}` : `, trúng: ${sg(m.advH)}, bị đỡ: ${sg(m.advB)}`}</small></span><b>${key}</b></li>`; }).join(''); };
let mc = 0; function drawMoves() { const c = CHARS[mc]; $('mt').innerHTML = CHARS.map((q, i) => `<button class="btn" data-m="${i}" aria-pressed="${i === mc}">${q.name}</button>`).join(''); $('mb').innerHTML = [[c, ports[mc]], [c.form, ports2[mc]]].map(([f, im], k) => `<div class="mv"><img src="${im}" alt=""><h3 class="d">${f.name}</h3><p>${k ? 'Dạng biến hình, kéo dài 11 giây' : c.role + '. ' + c.desc}</p><ol>${frames(c, k)}</ol></div>`).join(''); }
$('mt').onclick = e => { const b = e.target.closest('[data-m]'); if (b) { mc = +b.dataset.m; drawMoves(); } };
window.__game = { get g() { return g; }, get M() { return M; }, get S() { return S; }, get net() { return net; }, get sess() { return sess; }, frame, go, startMatch, get phase() { return M.phase; }, setAI(i, lv) { ai[i] = mkAI(POLICY[M.c[i]], LEVELS[lv], Math.random); }, V, views: () => views };
(async () => {
  try {
    V.initGL($('c')); V.resize(); addEventListener('resize', V.resize); await V.loadAll(p => { $('lb').style.width = p * 100 + '%'; }); V.initFX(); ports = V.portraits(); ports2 = V.portraits(true); V.setStage(S.stage); mkViews(...S.p);
    const h = window.claude?.hot; h?.snapshot?.(() => ({ S, scr: scr === 'fight' ? 'sel' : scr })); const boot = d => { if (d?.S?.p) S = { ...S, ...d.S }; if (invite) { S.mode = 'net'; go('net'); } else go(['keys', 'bal', 'moves', 'net'].includes(d?.scr) ? d.scr : 'menu'); if (!window.__stop) requestAnimationFrame(function L(n) { frame(n); if (!window.__stop) requestAnimationFrame(L); }); }; h?.ready ? h.ready(boot) : boot(h?.data);
  } catch (e) { console.error(e); $('lt').textContent = 'Không khởi động được đồ họa 3D. Hãy thử tải lại trang hoặc dùng Chrome, Edge bản mới. (' + e.message + ')'; }
})();

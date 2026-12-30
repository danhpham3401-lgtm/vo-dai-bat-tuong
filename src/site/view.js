// Phần hình ảnh 3D: nhân vật, sân đấu, hiệu ứng, máy quay.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CHARS } from './chars.js';
import { total } from './engine.js';

// tên động tác: [clip, thời điểm chạm, bắt đầu, kết thúc] (giây)
const CLIP = { chop: ['1H_Melee_Attack_Chop', .67, .3, 1.07], diag: ['1H_Melee_Attack_Slice_Diagonal', .45, .1, .95], horiz: ['1H_Melee_Attack_Slice_Horizontal', .3, .05, .95], stab: ['1H_Melee_Attack_Stab', .45, .15, 1.3], jchop: ['1H_Melee_Attack_Jump_Chop', .78, .3, 1.3], chop2: ['2H_Melee_Attack_Chop', .83, .3, 1.55], slice2: ['2H_Melee_Attack_Slice', .43, .08, 1.05], stab2: ['2H_Melee_Attack_Stab', .45, .12, 1.4], spin: ['2H_Melee_Attack_Spinning', .3, 0, .67], dchop: ['Dualwield_Melee_Attack_Chop', .57, .2, 1.2], dslice: ['Dualwield_Melee_Attack_Slice', .62, .2, 1.15], dstab: ['Dualwield_Melee_Attack_Stab', .45, .12, 1.4], kick: ['Unarmed_Melee_Attack_Kick', .37, .05, .9], pa: ['Unarmed_Melee_Attack_Punch_A', .48, .2, 1.2], pb: ['Unarmed_Melee_Attack_Punch_B', .52, .2, 1.4], bash: ['Block_Attack', .43, .1, 1.05], drink: ['Use_Item', .7, .1, 1.3], shoot: ['2H_Ranged_Shoot', .12, 0, .95], cast: ['Spellcast_Shoot', .3, 0, .9], raise: ['Spellcast_Raise', .67, 0, 1.9], long: ['Spellcast_Long', 1.0, .1, 2.4], grab: ['Interact', .55, .15, 1.2], cheer: ['Cheer', .55, .1, 1.5], throw: ['Throw', .75, .3, 1.3] };
const M = [], MODEL = {}, ANIM = {}; const extra = {};
const grad = new T.DataTexture(new Uint8Array([105, 170, 255]), 3, 1, T.RedFormat); grad.needsUpdate = true; grad.minFilter = grad.magFilter = T.NearestFilter;
const outMat = new T.MeshBasicMaterial({ color: 0x24090b, side: T.BackSide });
outMat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * .016;'); };

export let renderer, scene, camera, sun, hemi;
export function initGL(canvas) {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  scene = new T.Scene(); camera = new T.PerspectiveCamera(30, 1, .5, 120);
  sun = new T.DirectionalLight(0xffffff, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -3, far: 40 }); sun.shadow.bias = -.002; sun.shadow.normalBias = .03;
  hemi = new T.HemisphereLight(0xffffff, 0x884433, 1.6); scene.add(sun, sun.target, hemi);
}
export function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

export async function loadAll(prog) {
  const ld = new GLTFLoader(), ids = [...new Set(CHARS.map(c => c.model))], list = ['anims', 'blade', 'staff', ...ids]; let done = 0;
  const get = async n => {
    let b, u; const F = window.__files; const un = b => { const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
    if (F) u = new Uint8Array(await new Response(new Blob([un(atob(F[n]))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    else { const r = await fetch(`models/${n}.json`); if (!r.ok) throw new Error('Không tải được ' + n); u = un(atob((await r.json())[0].glb)); }
    const g = await ld.parseAsync(u.buffer, ''); prog(++done / list.length); return g;
  };
  const tex = n => new Promise((r, j) => new T.TextureLoader().load(window.__files ? 'data:image/png;base64,' + window.__files[n + '.png'] : `models/${n}.png`, t => { t.flipY = false; t.colorSpace = T.SRGBColorSpace; r(t); }, 0, j));
  const all = await Promise.all(list.map(get)), tx = await Promise.all(ids.map(tex));
  for (const a of all[0].animations) ANIM[a.name] = a;
  extra.blade = all[1].scene; extra.staff = all[2].scene; ids.forEach((n, i) => MODEL[n] = { scene: all[i + 3].scene, tex: tx[i] }); CHARS.forEach((c, i) => M[i] = MODEL[c.model]);
}

const ax = new T.Vector3(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion(), shG = new T.RingGeometry(.55, .95, 28, 1, -1.15, 2.3);
const DG = { c: new T.ConeGeometry(1, 1, 6), s: new T.IcosahedronGeometry(1, 1), b: new T.BoxGeometry(1, 1, 1), t: new T.TorusGeometry(1, .13, 6, 24), o: new T.OctahedronGeometry(1) };
const HUE = 'uniform float hue, sat;\n', HUE2 = '#include <map_fragment>\n { vec3 k = vec3(.57735), c = diffuseColor.rgb; float s = sin(hue), q = cos(hue); c = c * q + cross(k, c) * s + k * dot(k, c) * (1. - q); float l = dot(c, vec3(.3, .59, .11)); diffuseColor.rgb = max(vec3(0.), mix(vec3(l), c, sat)); }';
// vũ khí dựng riêng cho tướng mới, trục dọc theo cán
function forge(kind, F) {
  const g = new T.Group(), c = F ? lam(F.color, .7) : null, st = c || lam(0xdfe8ee, .25), wd = lam(F ? 0x2a1a2e : 0x6b3f22), gd = lam(0xe8b23a, .2), ad = (q, m, p, s, r) => { const o = new T.Mesh(DG[q], m); o.position.set(...p); o.scale.set(...s); if (r) o.rotation.set(...r); g.add(o); return o; };
  if (kind === 'spear') { ad('b', wd, [0, .45, 0], [.07, 2.5, .07]); ad('c', st, [0, 2, 0], [.14, .62, .07]); ad('s', gd, [0, 1.66, 0], [.1, .1, .1]); ad('c', lam(0xd8261c, .2), [0, 1.5, 0], [.17, .3, .17]); ad('c', gd, [0, -.88, 0], [.07, .2, .07], [Math.PI, 0, 0]); }
  if (kind === 'scythe') { ad('b', wd, [0, .4, 0], [.07, 2.3, .07]); ad('s', gd, [0, 1.52, 0], [.11, .11, .11]); const sh = new T.Shape(); sh.moveTo(-.1, -.12); sh.quadraticCurveTo(.75, .2, 1.2, -.62); sh.quadraticCurveTo(.62, -.16, -.1, -.34); const o = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: .05, bevelEnabled: true, bevelSize: .02, bevelThickness: .015, bevelSegments: 1, curveSegments: 14 }), st); o.position.set(-.025, 1.72, 0); o.rotation.y = -Math.PI / 2; o.castShadow = true; g.add(o); }
  if (kind === 'fist') { ad('s', gd, [0, .02, 0], [.2, .2, .2]); ad('t', c || lam(0xffe92e, .9), [0, .02, 0], [.25, .25, .25], [1.57, 0, 0]); }
  g.traverse(o => { if (o.isMesh) o.userData.own = 1; }); return g;
}
export class View {
  constructor(ci, alt, form) {
    this.fm = !!form; const F = form && CHARS[ci].form;
    this.ch = CHARS[ci]; this.root = new T.Group(); this.piv = new T.Group(); const K = this.ch.look || {}; this.body = clone(M[ci].scene); this.root.add(this.piv); this.piv.add(this.body);
    this.mat = new T.MeshToonMaterial({ map: M[ci].tex, gradientMap: grad, color: alt ? 0xa9c4ff : 0xffffff });
    if (F) { const tint = { value: new T.Color(F.color) }; this.mat.onBeforeCompile = s => { s.uniforms.tint = tint; s.fragmentShader = 'uniform vec3 tint;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float lum = dot(diffuseColor.rgb, vec3(.3, .55, .15)); diffuseColor.rgb = mix(diffuseColor.rgb, tint * (lum * 2.7 + .08), .74);'); }; this.mat.customProgramCacheKey = () => 'form'; this.glow = new T.Color(F.color); }
    else if (K.tint) { const tint = { value: new T.Color(K.tint) }; this.mat.onBeforeCompile = s => { s.uniforms.tint = tint; s.fragmentShader = 'uniform vec3 tint;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float lum = dot(diffuseColor.rgb, vec3(.3, .55, .15)); diffuseColor.rgb = mix(diffuseColor.rgb, tint * (lum * 2.6 + .05), .72);'); }; this.mat.customProgramCacheKey = () => 'tint'; }
    else if (K.hue) { const h = { value: K.hue }, sa = { value: K.sat || 1 }; this.mat.onBeforeCompile = s => { s.uniforms.hue = h; s.uniforms.sat = sa; s.fragmentShader = HUE + s.fragmentShader.replace('#include <map_fragment>', HUE2); }; this.mat.customProgramCacheKey = () => 'hue'; }
    this.mats = [this.mat]; const plain = tex => { const m = new T.MeshToonMaterial({ map: tex, gradientMap: grad, color: alt ? 0xa9c4ff : 0xffffff }); this.mats.push(m); return m; };
    for (const n of K.drop || []) this.body.getObjectByName(n)?.removeFromParent();
    if (K.keep) { const m = plain(M[ci].tex); for (const n of K.keep) this.body.getObjectByName(n)?.traverse(o => { if (o.isMesh) o.userData.mat = m; }); }
    for (const src in K.parts || {}) { // mượn bộ phận từ mô hình khác, gắn lại vào đúng xương
      const m = plain(MODEL[src].tex), from = clone(MODEL[src].scene);
      for (const n of K.parts[src]) { const p = from.getObjectByName(n), list = []; p.traverse(o => { if (o.isMesh) list.push(o); });
        for (const o of list) { o.userData.mat = m; if (o.isSkinnedMesh) { const sk = new T.Skeleton(o.skeleton.bones.map(b => this.body.getObjectByName(b.name)), o.skeleton.boneInverses); this.body.add(o); o.bind(sk, o.bindMatrix); } else this.body.getObjectByName(o.parent.isBone || o.parent.type === 'Bone' ? o.parent.name : p.parent.name).add(o); } } }
    const gear = F || this.ch;
    const slot = this.body.getObjectByName('handslotr');
    for (const s of ['handslotr', 'handslotl']) for (const w of [...this.body.getObjectByName(s).children]) if (!gear.show.includes(w.name)) w.removeFromParent();
    if (gear.weapon) { const w = extra[gear.weapon].clone(); if (F && F.big) w.scale.setScalar(1.45); slot.add(w); }
    if (gear.wep) for (const s of gear.wep === 'fist' ? ['handslotr', 'handslotl'] : ['handslotr']) { const w = forge(gear.wep, F); if (F && F.big) w.scale.setScalar(1.25); this.body.getObjectByName(s).add(w); }
    const ms = []; this.body.traverse(o => { if (o.isMesh) ms.push(o); });
    for (const o of ms) { if (!o.userData.own) o.material = o.userData.mat || this.mat; o.castShadow = true; o.frustumCulled = false; const l = o.clone(false); l.material = outMat; l.castShadow = false; if (o.isSkinnedMesh) l.bind(o.skeleton, o.bindMatrix); o.parent.add(l); }
    this.bones = ['hips', 'spine', 'head', 'upperlegl', 'lowerlegl', 'footl', 'upperlegr', 'lowerlegr', 'footr'].map(n => { const o = this.body.getObjectByName(n); return { o, q: o.quaternion.clone(), p: o.position.clone() }; });
    this.shield = new T.Mesh(shG, new T.MeshBasicMaterial({ color: 0x8fe8ff, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide })); this.root.add(this.shield); this.mx = new T.AnimationMixer(this.body); this.act = {}; this.cur = null; this.clock = 0; this.cr = 0; this.yaw = null; this.flash = 0; this.shake = 0; this.mode = '';
    this.deco = []; if (F) dress(this, ci, F.color); else trim(this, ci); this.body.scale.setScalar(F ? 1.1 : 1);
    scene.add(this.root);
  }
  a(n) { return this.act[n] || (this.act[n] = (() => { const x = this.mx.clipAction(ANIM[n]); x.timeScale = 0; x.play(); x.setEffectiveWeight(0); x.w = 0; return x; })()); }
  play(n, time, k = .3) { const x = this.a(n); this.cur = x; x.time = Math.max(0, Math.min(ANIM[n].duration - .001, time)); this.k = k; }
  loop(n, dt, sp = 1) { const d = ANIM[n].duration; this.clock += dt * sp; this.play(n, this.clock % d, .22); }
  apply(dt) {
    // trả xương về đúng giá trị của hoạt ảnh trước khi trộn, nếu không góc ngồi sẽ cộng dồn
    for (const b of this.bones) { b.o.quaternion.copy(b.q); b.o.position.copy(b.p); }
    const k = 1 - Math.pow(1 - this.k, dt * 60); let s = 0;
    for (const n in this.act) { const x = this.act[n]; x.w += ((x === this.cur ? 1 : 0) - x.w) * k; if (x.w < .01 && x !== this.cur) x.w = 0; s += x.w; }
    for (const n in this.act) this.act[n].setEffectiveWeight(this.act[n].w / s); this.mx.update(0);
    for (const b of this.bones) { b.q.copy(b.o.quaternion); b.p.copy(b.o.position); }
  }
  // tư thế ngồi: hạ hông, gập gối, bàn chân vẫn đặt trên sàn, người cúi nhẹ, mắt nhìn thẳng
  sit(c) {
    if (c < .01) return; const [hip, sp, hd, ul, ll, fl, ur, lr, fr] = this.bones.map(b => b.o); hip.position.y -= .17 * c; const A = .62 * c, C = 1.3 * c;
    this.body.updateWorldMatrix(true, true); ax.set(1, 0, 0).transformDirection(this.body.matrixWorld);
    for (const [o, a] of [[ul, -A], [ll, A + C], [fl, -C], [ur, -A], [lr, A + C], [fr, -C], [sp, .34], [hd, -.3]]) { o.parent.getWorldQuaternion(q1); q2.setFromAxisAngle(ax, o === sp || o === hd ? a * c : a); q3.copy(q1).invert().multiply(q2).multiply(q1); o.quaternion.premultiply(q3); o.updateWorldMatrix(false, true); }
  }
  update(f, dt, win) {
    const R = this.root, m = f.m; const ft = f.tf ?? f.t; let hop = 0, flip = 0, cr = f.crouch || f.st === 'crouch' ? 1 : 0;
    R.position.set(f.x + (this.shake > 0 ? Math.sin(this.shake * 110) * .3 * this.shake : 0), f.y, 0);
    const yaw = f.dir * (Math.PI / 2 - .38); if (this.yaw === null) this.yaw = yaw; this.yaw += (yaw - this.yaw) * Math.min(1, dt * 18); R.rotation.y = this.yaw;
    if (win) this.loop(this.ch.win, dt, .8);
    else if (f.st === 'move' && m) {
      const c = CLIP[m.clip], ctr = m.ctr && !f.on, n = (m.hits || m.shots || 1), gap = m.gap || 0; let t = ft, s;
      if (f.grabbed) { const q = t - f.grabbed.t, th = CLIP.chop; s = q < 20 ? th[2] + (q / 20) * (th[1] - th[2]) : th[1] + (q - 20) / 24 * (th[3] - th[1]); this.play(th[0], s, .4); }
      else if (ctr) this.play('Blocking', .2, .5);
      else if (m.dive && t >= m.su) this.play(c[0], c[1], .5);
      else if (m.loop) { this.play(c[0], (t * .036) % .66, .4); }
      else {
        if (t < m.su) s = c[2] + (c[1] - c[2]) * Math.pow(t / m.su, 1.6); else {
          const q = t - m.su, last = (n - 1) * gap;
          if (q < last) { const u = (q % gap) / gap; s = c[1] + (u < .5 ? u : 1 - u) * -.45 * (n > 1 ? 1 : 0); if (m.clip === 'pa' && (q / gap | 0) % 2) { this.play(CLIP.pb[0], CLIP.pb[1] - (u < .5 ? u : 1 - u) * .3, .6); s = null; } }
          else { const u = (q - last) / (m.ac + m.re); s = c[1] + (c[3] - c[1]) * u * u * .6 + (c[3] - c[1]) * .4 * u; }
        }
        if (s !== null) this.play(c[0], s, .5);
      }
      if (m.flip && t < 18) flip = -t / 18 * Math.PI * 2; if (m.clip === 'spin' && m.vy) R.rotation.y += t * .5; if (m.burst) R.position.y += .15 * Math.sin(Math.min(1, t / 14) * Math.PI);
      if (m.guard === 'low') cr = .8;
    } else switch (f.st) {
      case 'fwd': this.loop('Walking_A', dt, 1.5); break; case 'back': this.loop('Walking_Backwards', dt, 1.4); break;
      case 'dash': this.loop('Running_A', dt, 1.7); break; case 'adash': this.play('Dodge_Forward', ft / 12 * .35, .5); break; case 'bdash': this.play('Dodge_Backward', ft / 22 * .4, .5); break;
      case 'prejump': case 'jump': this.play('Jump_Start', .3 + Math.min(.29, ft / 60)); break; case 'land': this.play('Jump_Land', .3); cr = .5; break;
      case 'guard': case 'block': this.play('Blocking', .2, .5); break; case 'hit': this.play('Hit_A', .06 + ft / Math.max(16, f.stun) * .5, .7); break; case 'thrown': this.play('Hit_B', .12); break;
      case 'air': this.play('Death_A', Math.min(.42, .12 + ft / 60), .5); break; case 'down': this.play('Death_A', .5 + Math.min(.29, ft / 40), .5); break;
      case 'kip': { const u = Math.min(1, ft / 12); this.play('Jump_Idle', .1, .8); flip = -(1 - u) * 1.55; hop = Math.sin(u * Math.PI) * .55; break; }
      case 'roll': { const u = Math.min(1, ft / 17); this.play('Dodge_Forward', .15, .8); flip = f.rd * f.dir * u * Math.PI * 2; cr = 1; hop = -.35 * Math.sin(u * Math.PI); break; }
      case 'getup': this.play('Lie_StandUp', 1.1 + ft / 16 * 1.1, .4); break; default: this.loop(this.fm ? this.ch.form.idle : this.ch.idle, dt, 1.1);
    }
    this.cr += (cr - this.cr) * Math.min(1, dt * 22); this.piv.scale.set(1 + .05 * this.cr, 1 - .16 * this.cr, 1 + .05 * this.cr); this.piv.position.y = (flip ? 1 : 0) + hop; this.body.position.y = flip ? -1 : 0; this.piv.rotation.x = flip;
    this.apply(dt); this.sit(this.cr);
    const gd = f.st === 'guard' || f.st === 'block'; this.shield.rotation.y = -R.rotation.y; this.shield.position.set(-f.dir * .1, 1 - .25 * this.cr, .8).applyAxisAngle(ax.set(0, 1, 0), -R.rotation.y); this.shield.scale.set(f.dir * .95, 1.05 - .25 * this.cr, 1); const so = this.shield.material; so.opacity += ((f.st === 'block' ? .85 : gd ? .5 : 0) - so.opacity) * Math.min(1, dt * 25); this.shield.visible = so.opacity > .02;
    this.flash = Math.max(0, this.flash - dt * 7);
    // đang né: thân mờ đi và để lại vệt
    const dz = f.dg > 0 || f.st === 'roll' && f.t < 17; this.mat.transparent = dz; this.mat.opacity = dz ? .42 : 1; if (dz && f.st !== 'roll' && dt > .002) puff('glow', f.x, f.y + .4 + Math.random() * 1.3, this.fm ? this.glow.getHex() : 0x8fe8ff, 1.1, .28, { add: 1, z: -.5 }); const inv = f.inv > 0 && f.st !== 'getup' && f.st === 'move';
    this.mat.emissive.set(this.fc || 0xffffff); this.mat.emissiveIntensity = Math.max(this.flash * .45, f.armor ? .3 : 0, inv ? .18 : 0, this.fm ? .13 : 0); if (!this.flash) this.fc = f.armor ? 0xffaa22 : this.fm ? this.glow.getHex() : 0xffffff;
    this.age = (this.age || 0) + dt; for (const d of this.deco) d(this.age);
    if (this.fm && dt > .002 && Math.random() < .5) puff('glow', f.x + (Math.random() - .5) * .9, f.y + Math.random() * 1.2, this.glow.getHex(), .5 + Math.random() * .4, .5, { vy: 2, add: 1, z: -.4 });
    if (m && m.pull && f.st === 'move' && f.t >= m.pull[0] && f.t <= m.pull[1] && f.t % 3 === 0) { const s = m.both && f.t % 2 ? -f.dir : f.dir; puff('shard', f.x + s * (1.4 + Math.random() * 2), f.y + .4 + Math.random() * 1.3, this.fm ? this.glow.getHex() : 0xbfe8ff, .6, .25, { vx: -s * 7, rot: 0, asp: .4 }); }
    if (m && m.ctr && f.st === 'move' && !f.on && f.t >= m.ctr[0] && f.t <= m.ctr[1]) { this.fc = 0x9ff0ff; this.mat.emissive.set(0x9ff0ff); this.mat.emissiveIntensity = .45; }
    for (const q of this.mats) if (q !== this.mat) { q.emissive.copy(this.mat.emissive); q.emissiveIntensity = this.mat.emissiveIntensity; q.transparent = this.mat.transparent; q.opacity = this.mat.opacity; }
    const tl = m && m.tele && f.st === 'move' && f.t > m.tele - 5 && f.t < m.tele + 4; this.piv.visible = !tl;
  }
  dispose() { scene.remove(this.root); this.mats.forEach(m => m.dispose()); this.shield.material.dispose(); }
}

// Trang phục dạng biến hình: dựng thêm từ khối đơn giản, gắn vào xương để chuyển động theo người
function dress(v, ci, col) {
  const at = n => v.body.getObjectByName(n), M1 = lam(col, .75), M2 = lam(0xfff6dc, .5), dk = lam(0x2a1216, .1);
  const add = (p, g, m, pos, s, r) => { const o = new T.Mesh(DG[g], m); o.position.set(...pos); o.scale.set(...s); if (r) o.rotation.set(...r); o.castShadow = true; p.add(o); return o; }, chest = at('chest'), head = at('head');
  const spin = (n, R, y, mk, sp = 1.4) => { const g = new T.Group(); g.position.y = y; v.piv.add(g); for (let i = 0; i < n; i++) { const h = new T.Group(), a = i / n * 6.283; h.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); h.rotation.y = -a; mk(h, i); g.add(h); } v.deco.push(t => { g.rotation.y = t * sp; g.position.y = y + Math.sin(t * 2.2) * .07; }); };
  const wings = (m, n, L, up, w = .1) => { for (const s of [-1, 1]) { const g = new T.Group(); g.position.set(s * .16, .22, -.3); chest.add(g); for (let i = 0; i < n; i++) { const a = up - i * .36, l = L * (1 - i * .13); add(g, 'c', m, [s * Math.cos(a) * l * .5, Math.sin(a) * l * .5, -.05 * i], [w, l, .05], [0, 0, s * (a - Math.PI / 2)]); } v.deco.push(t => { g.rotation.y = s * (.35 + Math.sin(t * 3) * .18); }); } };
  const horns = (m, L, w, y = .95) => { for (const s of [-1, 1]) { add(head, 'c', m, [s * .52, y, 0], [w, L, w], [0, 0, -s * .75]); } };
  if (ci === 0) { wings(M2, 5, 1.35, 1.1, .13); const h = add(head, 't', M1, [0, 1.42, -.05], [.42, .42, .42], [Math.PI / 2 - .2, 0, 0]); v.deco.push(t => { h.position.y = 1.42 + Math.sin(t * 2.5) * .04; }); spin(4, 1.15, 1.1, g => { add(g, 'c', M1, [0, .1, 0], [.07, .8, .03], [Math.PI, 0, 0]); add(g, 'b', M2, [0, .5, 0], [.24, .06, .07]); }); }
  if (ci === 1) { horns(M2, .85, .13); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) add(chest, 'c', M1, [s * (.42 - i * .1), .42 + i * .07, -.12 - i * .05], [.11, .42 - i * .06, .11], [-.4, 0, -s * (.9 - i * .3)]); spin(5, .95, .25, g => add(g, 's', M1, [0, 0, 0], [.12, .12, .12]), 3); }
  if (ci === 2) { for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, f = add(head, 'c', i % 2 ? M1 : lam(0xffe07a, .9), [Math.cos(a) * .62, .95, Math.sin(a) * .62], [.13, .5, .13]); v.deco.push(t => { f.scale.y = .5 + Math.sin(t * 9 + i * 2) * .16; }); } spin(5, 1.25, 1.05, g => { add(g, 's', M1, [0, 0, 0], [.17, .17, .17]); add(g, 'c', lam(0xffe07a, 1), [0, .2, 0], [.1, .28, .1]); }, 1.8); }
  if (ci === 3) { wings(M1, 4, 1.25, 1.25, .16); spin(3, 1.15, .7, g => add(g, 't', M2, [0, 0, 0], [.2, .2, .1], [0, 1.57, 0]), 4); horns(M1, .55, .09, .75); }
  if (ci === 4) { for (const s of [-1, 1]) { const g = new T.Group(); g.position.set(s * .1, .3, -.32); chest.add(g); let p = g; for (let i = 0; i < 5; i++) { const q = new T.Group(); q.position.set(i ? 0 : 0, 0, i ? -.3 : 0); add(q, 'b', M1, [0, 0, -.15], [.13 - i * .015, .04, .32]); p.add(q); p = q; v.deco.push(t => { q.rotation.x = Math.sin(t * 5 - i * .8) * .28 + (i ? 0 : -.35); q.rotation.y = Math.sin(t * 3.4 - i * .7 + s) * .2; }); } } horns(dk, .6, .1, .8); spin(3, 1.1, 1, g => add(g, 'o', M1, [0, 0, 0], [.13, .3, .05]), 5); }
  if (ci === 5) { horns(M1, .75, .1, 1.05); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const f = add(chest, 'c', M1, [s * (.46 + i * .08), .5, -.05 - i * .16], [.15, .62, .15], [0, 0, -s * .5]); v.deco.push(t => { f.scale.y = .62 + Math.sin(t * 8 + i * 2 + s) * .16; }); } wings(dk, 3, 1.1, .7, .16); }
  if (ci === 6) { for (let i = 0; i < 7; i++) add(head, 'c', M2, [Math.cos(i / 7 * 6.283) * .55, .78, Math.sin(i / 7 * 6.283) * .55], [.07, .42, .07]); spin(3, 1.25, 1.2, g => { add(g, 's', M1, [0, 0, 0], [.22, .22, .22]); add(g, 'b', M1, [0, -.2, 0], [.2, .14, .18]); add(g, 's', dk, [.17, .03, .09], [.06, .07, .06]); add(g, 's', dk, [.17, .03, -.09], [.06, .07, .06]); }, 1.6); }
  if (ci === 8) { for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const f = add(chest, 'c', dk, [s * (.2 + i * .13), .1 - i * .05, -.34 - i * .04], [.13, .95 - i * .12, .06], [Math.PI + .25, 0, s * (.25 + i * .2)]); v.deco.push(t => { f.rotation.x = Math.PI + .3 + Math.sin(t * 4 + i) * .16; }); } spin(6, 1.1, .5, g => add(g, 's', M1, [0, 0, 0], [.1, .1, .1]), 2.4); const h = add(head, 't', M1, [0, 1.35, -.1], [.5, .5, .35], [1.35, 0, 0]); v.deco.push(t => { h.rotation.z = t; }); }
  if (ci === 9) { horns(M2, .7, .1, 1.02); flags(v, M1); spin(8, 1.2, .8, (g, i) => { add(g, 's', M1, [0, Math.sin(i) * .1, 0], [.15 - i * .008, .15 - i * .008, .2]); }, 2); for (let i = 0; i < 4; i++) add(head, 'c', M1, [0, 1.1 - i * .12, -.25 - i * .14], [.1, .4, .1], [-.7 - i * .25, 0, 0]); }
  if (ci === 10) { const h = add(head, 't', M2, [0, 1.38, 0], [.4, .4, .4], [Math.PI / 2 - .15, 0, 0]); v.deco.push(t => { h.position.y = 1.38 + Math.sin(t * 2) * .05; }); gourd(chest, M1); spin(6, 1.15, .7, (g, i) => add(g, 's', i % 2 ? M1 : M2, [0, (i % 3) * .2, 0], [.13, .13, .13]), 1.6); for (const s of [-1, 1]) { const r = add(chest, 't', M1, [s * .55, .25, -.25], [.3, .55, .2], [0, s * .5, s * .5]); v.deco.push(t => { r.rotation.z = s * .5 + Math.sin(t * 3 + s) * .2; }); } }
  if (ci === 11) { spin(6, 1.0, 1.25, g => { add(g, 'b', dk, [0, 0, 0], [.09, .3, .3]); add(g, 't', M1, [0, 0, 0], [.17, .17, .1], [0, 1.57, 0]); }, 2.2); for (let i = 0; i < 7; i++) { const f = add(head, 'c', M1, [(i - 3) * .15, 1.12 - Math.abs(i - 3) * .06, -.1], [.09, .55, .09], [-.25, 0, -(i - 3) * .28]); v.deco.push(t => { f.scale.y = .5 + (Math.sin(t * 23 + i * 9) > 0 ? .16 : 0); }); } }
  if (ci === 7) { for (const h of ['handr', 'handl']) { const f = add(at(h), 's', M1, [0, .08, 0], [.24, .24, .24]); v.deco.push(t => f.scale.setScalar(.23 + Math.sin(t * 11) * .03)); } for (let i = 0; i < 5; i++) { const f = add(head, 'c', M1, [0, 1 - Math.abs(i - 1) * .05, .3 - i * .22], [.12, .62, .17], [-.25 - i * .2, 0, 0]); v.deco.push(t => { f.scale.y = .6 + Math.sin(t * 9 + i) * .12; }); } spin(2, 1.05, .9, g => add(g, 't', M1, [0, 0, 0], [.26, .26, .2], [0, 1.57, 0]), 3); }
}
const flags = (v, m) => { const chest = v.body.getObjectByName('chest'); for (let i = 0; i < 4; i++) { const s = i < 2 ? -1 : 1, k = i % 2, g = new T.Group(), p = new T.Mesh(DG.b, lam(0x6b3f22)), f = new T.Mesh(DG.c, m); g.position.set(s * (.12 + k * .16), .3, -.34); g.rotation.set(-.25, 0, -s * (.2 + k * .38)); p.scale.set(.03, 1.25, .03); p.position.y = .5; f.scale.set(.2, .5, .03); f.position.set(s * .22, .92, 0); f.rotation.z = -s * Math.PI / 2; g.add(p, f); chest.add(g); v.deco.push(t => { f.rotation.y = Math.sin(t * 5 + i) * .35; }); } };
const gourd = (p, m) => { for (const [y, r] of [[-.02, .24], [.3, .16]]) { const o = new T.Mesh(DG.s, m); o.position.set(.18, y, -.42); o.scale.setScalar(r); p.add(o); } const c = new T.Mesh(DG.b, lam(0xd8261c)); c.position.set(.18, .14, -.42); c.scale.set(.26, .05, .26); p.add(c); };
// phụ kiện dạng thường của tướng mới
function trim(v, ci) {
  const chest = v.body.getObjectByName('chest'), head = v.body.getObjectByName('head');
  if (ci === 9) { flags(v, lam(0xd8261c, .15)); const b = new T.Mesh(DG.t, lam(0xd8261c, .1)); b.position.set(0, .62, 0); b.scale.set(.53, .53, .6); b.rotation.x = 1.5; head.add(b); }
  if (ci === 10) gourd(chest, lam(0xc98a3a)); if (ci === 11) for (const s of [-1, 1]) { const o = new T.Mesh(DG.c, lam(0xffe92e, .8)); o.position.set(s * .56, .72, .05); o.scale.set(.07, .5, .07); o.rotation.z = -s * .7; head.add(o); }
}
export function portraits(form) {
  const S = 192, rt = new T.WebGLRenderTarget(S, S, { samples: 4, colorSpace: T.SRGBColorSpace }), sc = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, .1, 20), buf = new Uint8Array(S * S * 4), cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = cv.height = S;
  const l = new T.DirectionalLight(0xffffff, 2.6); l.position.set(2, 4, 5); sc.add(l, new T.HemisphereLight(0xffffff, 0xbb7755, 1.8)); rt.texture.colorSpace = T.SRGBColorSpace;
  return CHARS.map((c, i) => {
    const v = new View(i, false, form); scene.remove(v.root); for (const d of v.deco) d(.4); sc.add(v.root); v.root.rotation.y = .35; v.k = 1; v.play(form ? c.form.idle : c.idle, .2); v.k = 1; v.apply(1); sc.background = new T.Color(c.color).multiplyScalar(.6); cam.position.set(0, 1.75, 5.6); cam.lookAt(0, 1.55, 0);
    renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf); renderer.setRenderTarget(null); sc.remove(v.root); v.mat.dispose();
    const im = x.createImageData(S, S); for (let y = 0; y < S; y++) for (let q = 0; q < S; q++) { const a = ((S - 1 - y) * S + q) * 4, b = (y * S + q) * 4; for (let k = 0; k < 3; k++) im.data[b + k] = buf[a + k]; im.data[b + 3] = 255; }
    x.putImageData(im, 0, 0); return cv.toDataURL('image/png');
  });
}

// ---------- Hiệu ứng ----------
const spr = [], tx = {};
function mkTex(fn) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64); fn(x); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
export function initFX() {
  tx.star = mkTex(x => { x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 16 : 62 - (i % 4) * 9, a = i / 16 * Math.PI * 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); });
  tx.glow = mkTex(x => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 62); g.addColorStop(0, '#fff'); g.addColorStop(.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128); });
  tx.ring = mkTex(x => { x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(0, 0, 52, 0, 7); x.stroke(); });
  tx.puff = mkTex(x => { x.fillStyle = '#fff'; for (const [a, b, r] of [[-20, 8, 26], [18, 10, 28], [0, -14, 30], [-6, 22, 22]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } });
  tx.shard = mkTex(x => { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(-60, 0); x.lineTo(20, -9); x.lineTo(60, 0); x.lineTo(20, 9); x.fill(); });
  for (let i = 0; i < 110; i++) { const s = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false })); s.visible = false; s.life = 0; s.v = new T.Vector3(); scene.add(s); spr.push(s); }
}
export function puff(t, x, y, col, size, life, o = {}) {
  const s = spr.find(q => q.life <= 0); if (!s) return; s.material.map = tx[t]; s.material.color.set(col); s.material.blending = o.add ? T.AdditiveBlending : T.NormalBlending; s.material.rotation = o.rot ?? Math.random() * 6; s.position.set(x, y, o.z ?? .7); s.size = size; s.grow = o.grow ?? .6; s.life = s.max = life; s.v.set(o.vx || 0, o.vy || 0, 0); s.gr = o.g || 0; s.asp = o.asp || 1; s.visible = true;
}
// tia va chạm bắn theo hướng đòn, hình quạt hẹp; hs = độ lớn
export function spark(x, y, dir, col, n, hs) { for (let i = 0; i < n; i++) { const a = (Math.random() - .5) * 1.5, v = (5 + Math.random() * 9) * hs, c = Math.cos(a) * dir, z = Math.sin(a) + .15; puff('shard', x, y, i % 3 ? col : 0xffffff, (.35 + Math.random() * .45) * hs, .16 + Math.random() * .16, { vx: c * v, vy: z * v, rot: Math.atan2(z, c), grow: -.6, asp: .55, g: 9 }); } }
export function burst(x, y, col, n, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = sp * (.5 + Math.random()); puff('shard', x, y, col, .3 + Math.random() * .35, .25 + Math.random() * .15, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: a, grow: -.4, asp: 1 }); } }
export function fxTick(dt) { for (const s of spr) if (s.life > 0) { s.life -= dt; const u = 1 - s.life / s.max; s.position.addScaledVector(s.v, dt); s.v.y -= s.gr * dt; s.material.opacity = Math.min(1, (1 - u) * 1.8); const z = Math.max(.01, s.size * (1 + s.grow * u)); s.scale.set(z, z * s.asp, 1); if (s.life <= 0) s.visible = false; } }

const arcG = new T.RingGeometry(.62, 1, 24, 1, -1.25, 2.3); { const p = arcG.attributes.position, uv = arcG.attributes.uv; const c = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i)), u = (a + 1.25) / 2.3; c.set([1, 1, 1, Math.sin(Math.max(0, Math.min(1, u)) * Math.PI) * (r > .8 ? 1 : 0)], i * 4); } arcG.setAttribute('color', new T.BufferAttribute(c, 4)); }
export class Arc { constructor(col) { this.m = new T.Mesh(arcG, new T.MeshBasicMaterial({ color: col, transparent: true, vertexColors: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); this.m.visible = false; scene.add(this.m); }
  update(f) { const m = f.m; let on = false; if (f.st === 'move' && m && !m.proj && !m.grab && (m.heavy || f.mv.length > 1 && f.mv !== 'da' || f.mv === 'x')) { const n = m.hits || 1, q = f.t - m.su + 2, g = m.gap || 99, k = n > 1 ? Math.min(n - 1, Math.max(0, Math.floor(q / g))) : 0, u = (q - k * g) / (m.ac + 5); if (u >= 0 && u <= 1) { on = true; const lo = m.guard === 'low', s = m.reach * 1.05; this.m.position.set(f.x + f.dir * .2, f.y + (lo ? .35 : 1), .35); this.m.scale.set(f.dir * s, (lo ? .35 : m.vy && m.guard !== 'high' ? 1.5 : 1.05) * (k % 2 ? -1 : 1), 1); this.m.rotation.z = f.dir * (.7 - u * 1.4) * (lo ? .2 : 1); this.m.material.opacity = (1 - u) * .95; } } this.m.visible = on; }
  dispose() { scene.remove(this.m); this.m.material.dispose(); } }

const lam = (c, e = 0) => new T.MeshToonMaterial({ color: c, gradientMap: grad, emissive: c, emissiveIntensity: e });
const PM = { fire: lam(0xff7a1f, 1), core: lam(0xffe08a, 1), ice: lam(0x9fe8ff, .45), bone: lam(0xefe6c8, .15), wood: lam(0x6b3f22), steel: lam(0xe8eef2, .3), wave: new T.MeshBasicMaterial({ color: 0xffd45a, side: T.DoubleSide, transparent: true, vertexColors: true }), soul: lam(0x8fd8ff, .6), dark: lam(0x12202a), rock: lam(0x6d2a18, .5), holy: lam(0xffe9a0, 1), violet: lam(0xb06bff, .8), volt: lam(0xffe92e, 1), jade: lam(0x6fe39a, .7), beam: new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95 }), stone: lam(0x8a93a0, .1), warn: new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthWrite: false }) };
const GG = { s: new T.IcosahedronGeometry(1, 1), c: new T.ConeGeometry(1, 1, 5), b: new T.CylinderGeometry(1, 1, 1, 6), r: new T.RingGeometry(.75, 1, 24), t: new T.TorusGeometry(1, .16, 6, 20) };
const mk = (g, m, s, p, r) => { const o = new T.Mesh(GG[g], PM[m]); o.scale.set(...s); if (p) o.position.set(...p); if (r) o.rotation.set(...r); return o; };
const pv = new Map();
function mkProj(p) {
  const g = new T.Group();
  if (p.kind === 'fire') g.add(mk('s', 'fire', [.36, .36, .36]), mk('s', 'core', [.22, .22, .4]));
  else if (p.kind === 'wave') { const a = new T.Mesh(arcG, PM.wave); a.scale.set(p.d * 1.0, 1.05, 1); a.position.x = -p.d * .5; g.add(a); }
  else if (p.kind === 'bolt') { const a = Math.atan2(p.vy, p.vx) - Math.PI / 2; const h = new T.Group(); h.add(mk('b', 'wood', [.035, .8, .035]), mk('c', 'steel', [.09, .24, .09], [0, .48, 0]), mk('c', 'fire', [.1, .2, .03], [0, -.38, 0])); h.rotation.z = a; g.add(h); }
  else if (p.kind === 'skull') g.add(mk('s', 'soul', [.33, .33, .33]), mk('b', 'soul', [.17, .2, .17], [0, -.3, 0]), mk('s', 'dark', [.09, .1, .09], [p.d * .12 - .1, .02, .28]), mk('s', 'dark', [.09, .1, .09], [p.d * .12 + .12, .02, .27]));
  else if (p.kind === 'bone') for (let i = 0; i < 4; i++) g.add(mk('c', 'bone', [.13, .7 - i * .1, .13], [-p.d * i * .24, .25 - i * .05, (i % 2 - .5) * .25], [0, 0, -p.d * .35]));
  else if (p.m.spike) { g.w = mk('r', 'warn', [p.m.r + .25, p.m.r + .25, 1], [0, .03, 0], [-Math.PI / 2, 0, 0]); g.q = new T.Group(); if (p.kind === 'ice') for (let i = 0; i < 5; i++) { const a = i * 1.26; g.q.add(mk('c', 'ice', [.17, i ? 1.1 : 1.8, .17], i ? [Math.cos(a) * .32, .5, Math.sin(a) * .3] : [0, .9, 0], i ? [Math.sin(a) * .35, 0, -Math.cos(a) * .35] : null)); } else g.q.add(mk('s', 'rock', [.4, .4, .4]), mk('s', 'fire', [.3, .5, .3], [0, .35, 0])); g.add(g.w, g.q); }
  if (p.kind === 'holy') g.q.clear(), g.q.add(mk('b', 'holy', [.34, 3.2, .34], [0, 1.6, 0]), mk('b', 'core', [.5, .1, .5], [0, .1, 0]));
  if (p.kind === 'lava') g.q.clear(), g.q.add(mk('b', 'fire', [.36, 2.6, .36], [0, 1.3, 0]), mk('b', 'core', [.2, 2.9, .2], [0, 1.45, 0]), mk('s', 'rock', [.5, .25, .5]));
  if (p.kind === 'rain') { g.q.clear(); for (let i = 0; i < 7; i++) { const a = new T.Group(); a.add(mk('b', 'wood', [.03, .8, .03]), mk('c', 'steel', [.08, .22, .08], [0, -.48, 0], [Math.PI, 0, 0])); a.position.set((i % 4 - 1.5) * .3, i * .34, (i % 3 - 1) * .25); g.q.add(a); } }
  if (p.kind === 'hand') { g.q.clear(); g.q.add(mk('b', 'soul', [.22, 1.1, .16], [0, .5, 0])); for (let i = 0; i < 4; i++) g.q.add(mk('c', 'soul', [.08, .7, .08], [(i - 1.5) * .19, 1.35, 0], [0, 0, (1.5 - i) * .16])); }
  if (p.kind === 'axe') { const h = g.w2 = new T.Group(); h.add(mk('b', 'wood', [.05, .9, .05]), mk('c', 'steel', [.36, .5, .06], [.2, .3, 0], [0, 0, 1.57]), mk('c', 'steel', [.36, .5, .06], [-.2, .3, 0], [0, 0, -1.57])); g.add(h); g.sp = 18; }
  if (p.kind === 'star') { const h = g.w2 = new T.Group(); for (let i = 0; i < 4; i++) h.add(mk('c', 'steel', [.12, .34, .04], [Math.cos(i * 1.57) * .16, Math.sin(i * 1.57) * .16, 0], [0, 0, i * 1.57 - 1.57])); g.add(h); g.sp = 26; }
  if (p.kind === 'sickle') { const h = g.w2 = new T.Group(); h.add(mk('b', 'wood', [.04, .7, .04], [0, -.1, 0])); for (let i = 0; i < 5; i++) h.add(mk('c', 'violet', [.11 - i * .012, .3, .04], [.06 + i * .14, .28 - i * i * .025, 0], [0, 0, -1.57 - i * .22])); g.add(h); g.sp = 20; }
  if (p.kind === 'spear') g.add(mk('b', 'wood', [.045, 1.7, .045], [0, 0, 0], [0, 0, 1.5708]), mk('c', 'steel', [.13, .5, .07], [p.d * 1.05, 0, 0], [0, 0, -p.d * 1.5708]), mk('c', 'fire', [.13, .25, .13], [p.d * .72, 0, 0], [0, 0, -p.d * 1.5708]));
  if (p.kind === 'orb') { g.add(mk('s', 'volt', [.3, .3, .3]), mk('s', 'beam', [.18, .18, .18])); g.or = [0, 1, 2].map(i => mk('t', 'volt', [.44, .44, .25], null, [i, i * 2, 0])); g.add(...g.or); }
  if (p.kind === 'dragon') { g.dr = []; for (let i = 0; i < 9; i++) { const o = mk('s', 'jade', [.34 - i * .025, .34 - i * .025, .34 - i * .025], [-p.d * i * .34, 0, 0]); g.dr.push(o); g.add(o); if (i % 2) o.add(mk('c', 'core', [.3, .9, .3], [0, 1.1, 0])); } const h = g.dr[0]; h.scale.setScalar(.46); for (const s of [-1, 1]) h.add(mk('c', 'core', [.16, .95, .16], [-p.d * .4, .9, s * .4], [0, 0, p.d * .7]), mk('s', 'dark', [.17, .17, .17], [p.d * .6, .35, s * .5])); h.add(mk('b', 'jade', [.42, .8, .5], [p.d * .8, -.15, 0], [0, 0, 1.57])); }
  if (p.kind === 'thunder') { g.q.clear(); let x = 0; for (let i = 0; i < 7; i++) { const nx = (i % 2 ? .3 : -.3) * (1 - i * .05), dy = .62, a = Math.atan2(nx - x, dy); g.q.add(mk('b', 'volt', [.11, .78, .11], [(x + nx) / 2, .3 + i * dy, 0], [0, 0, -a]), mk('b', 'beam', [.05, .78, .05], [(x + nx) / 2, .3 + i * dy, .08], [0, 0, -a])); x = nx; } g.q.add(mk('s', 'volt', [.5, .18, .5])); }
  if (p.kind === 'quake') for (let i = 0; i < 5; i++) g.add(mk('c', i % 2 ? 'rock' : 'fire', [.2, .95 - i * .13, .2], [-p.d * i * .26, .15, (i % 2 - .5) * .3], [0, 0, -p.d * .3]));
  if (p.kind === 'rune' || p.kind === 'tomb') { const c = p.k && VC[p.c] || 'fire'; const r = mk('r', c, [.62, .62, 1], [0, .03, 0], [-Math.PI / 2, 0, 0]), r2 = mk('r', c, [.34, .34, 1], [0, .035, 0], [-Math.PI / 2, 0, 0]); g.add(r, r2); g.rn = 1; if (p.kind === 'tomb') g.add(mk('b', 'stone', [.3, .8, .12], [0, .4, 0]), mk('b', 'soul', [.05, .4, .14], [0, .5, 0]), mk('b', 'soul', [.16, .05, .14], [0, .55, 0])); else for (let i = 0; i < 4; i++) g.add(mk('c', c, [.07, .3, .07], [Math.cos(i * 1.57) * .45, .15, Math.sin(i * 1.57) * .45])); }
  if (p.kind === 'wall') for (let i = 0; i < 5; i++) g.add(mk('c', i % 2 ? 'fire' : 'core', [.2, 1.9 + (i % 2) * .4, .2], [(i - 2) * .14, 0, (i - 2) * .25]));
  if (p.kind === 'tornado') for (let i = 0; i < 6; i++) { const r = mk('t', 'jade', [.18 + i * .09, .18 + i * .09, .5], [0, -.85 + i * .38, 0], [Math.PI / 2, 0, 0]); g.add(r); }
  if (p.kind === 'chi') g.add(mk('s', 'core', [.34, .34, .34]), mk('s', 'beam', [.2, .2, .2]));
  if (p.kind === 'beam') { const L = p.m.len; const c = VC[p.c] || 'core'; g.bm = [mk('b', c, [p.m.r * .62, L, p.m.r * .62], [p.d * L / 2, 0, 0], [0, 0, 1.5708]), mk('b', 'beam', [p.m.r * .34, L, p.m.r * .34], [p.d * L / 2, 0, .1], [0, 0, 1.5708]), mk('s', 'beam', [p.m.r * .8, p.m.r * .8, p.m.r * .8])]; g.add(...g.bm); }
  if (p.m.big && !p.m.multi) g.scale.setScalar(1.6); if (p.kind === 'wave' && p.m.n) g.scale.setScalar(1.35);
  scene.add(g); return g;
}
const VC = ['holy', 'fire', 'fire', 'jade', 'fire', 'ice', 'soul', 'core', 'violet', 'jade', 'ice', 'volt'];
export function projs(list, dt) {
  const live = new Set();
  for (const p of list) { let g = pv.get(p.id); if (!g) { g = mkProj(p); pv.set(p.id, g); } live.add(p.id); g.position.set(p.x, p.y, 0);
    if (p.kind === 'fire') { g.rotation.z += dt * 9; if (Math.random() < .6) puff('glow', p.x - p.d * .2, p.y, 0xff7a1f, .7, .25, { add: 1, vx: -p.d, vy: .6 }); }
    if (g.sp) g.w2.rotation.z -= p.d * dt * g.sp; if (g.rn) { g.rotation.y += dt * 1.5; const k = Math.min(1, p.t / 20); g.scale.setScalar(k); } if (g.bm) { const k = Math.min(1, p.t / 5) * (1 + Math.sin(p.t * 1.3) * .12); g.bm.forEach((b, i) => { const s = b.userData.s || (b.userData.s = b.scale.clone()); b.scale.set(s.x * k, i < 2 ? s.y : s.y * k, s.z * k); }); if (Math.random() < .7) puff('shard', p.x + p.d * Math.random() * p.m.len, p.y + (Math.random() - .5), 0xffffff, .7, .2, { vx: p.d * 14, rot: 0, asp: .35 }); }
    if (g.or) { g.or.forEach((o, i) => { o.rotation.x += dt * (6 + i * 3); o.rotation.y += dt * 7; }); if (Math.random() < .5) puff('shard', p.x + (Math.random() - .5) * .8, p.y + (Math.random() - .5) * .8, 0xffe92e, .5, .12, { asp: .4 }); }
    if (g.dr) g.dr.forEach((o, i) => { o.position.y = Math.sin(p.t * .22 - i * .55) * .3; });
    if (p.kind === 'wall') g.children.forEach((c, i) => { c.scale.y = 1.9 + Math.sin(p.t * .5 + i * 2) * .35; }); if (p.kind === 'tornado') g.children.forEach((c, i) => { c.position.x = Math.sin(p.t * .25 + i * .7) * .16; c.rotation.z += dt * 12; });
    if (p.kind === 'skull') { g.position.y += Math.sin(p.t * .15) * .07; if (Math.random() < .4) puff('glow', p.x, p.y, 0x6fc8ff, .7, .35, { add: 1, vx: -p.d * .8, vy: .3 }); }
    if (p.kind === 'bolt' && p.t % 2) puff('shard', p.x - p.d * .5, p.y - p.vy * 4, 0xfff0c0, .5, .12, { rot: Math.atan2(p.vy, p.vx), asp: .5 });
    if (g.q) { const u = p.t / p.m.delay; g.w.visible = u < 1; if (['ice', 'holy', 'lava', 'hand', 'thunder'].includes(p.kind)) { const k = u < 1 ? 0 : Math.min(1, (p.t - p.m.delay) / 4); g.q.scale.set(1, Math.max(.01, k), 1); } else { g.q.position.set((1 - Math.min(1, u)) * -2 * p.d, .4 + (1 - Math.min(1, u)) * 5.5, 0); if (u >= 1 && !g.done) { g.done = 1; burst(p.x, .5, 0xff8a2a, 6, 4); puff('puff', p.x, .4, 0x7a2f1c, 1.1, .4); } if (u > 1.2) g.q.visible = false; } } }
  for (const [id, g] of pv) if (!live.has(id)) { scene.remove(g); g.traverse(o => o.isMesh && 0); pv.delete(id); }
}

// ---------- Sân đấu ----------
export const STAGES = [
  { n: 'Sân đình chiều', sky: ['#c8432b', '#f58a3c', '#ffd27a'], fog: 0xf7a04f, sun: 0xfff0d6, si: 2.6, hs: 0xffeedd, hg: 0x8a5a4a, floor: ['#b98a6a', '#a97b5e', '#c69a78', '#7a4f3c'] },
  { n: 'Rừng tre sớm', sky: ['#4fb3a5', '#a9dcb0', '#f4f2c4'], fog: 0xbfe0b4, sun: 0xfff6d8, si: 2.5, hs: 0xf2ffe0, hg: 0x4d6b35, floor: ['#a9a78a', '#9b9a7e', '#b7b498', '#6f7558'] },
  { n: 'Bến sông trăng', sky: ['#101d4a', '#28407e', '#5b77a8'], fog: 0x2f4a80, sun: 0xc9dcff, si: 2.1, hs: 0xa9c0ff, hg: 0x3a2c40, floor: ['#6a4a3a', '#5f4234', '#755242', '#38261f'] },
];
let stageG = null, tickers = [];
const rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
export function setStage(n) {
  if (stageG) { scene.remove(stageG); stageG.traverse(o => { if (o.geometry && !Object.values(GG).includes(o.geometry)) o.geometry.dispose(); }); } tickers = []; const S = STAGES[n], G = stageG = new T.Group(), R = rnd(7 + n); scene.add(G);
  const sk = document.createElement('canvas'); sk.width = 4; sk.height = 256; const x = sk.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 170); S.sky.forEach((c, i) => g.addColorStop(i / 2, c)); x.fillStyle = g; x.fillRect(0, 0, 4, 256); const st = new T.CanvasTexture(sk); st.colorSpace = T.SRGBColorSpace; scene.background = st;
  scene.fog = new T.Fog(S.fog, 22, 62); sun.color.set(S.sun); sun.intensity = S.si; hemi.color.set(S.hs); hemi.groundColor.set(S.hg); sun.position.set(n === 1 ? 5 : -5, 10, 8);
  const add = (geo, col, p, s, r, o = {}) => { const m = new T.Mesh(geo, col.isMaterial ? col : lam(col, o.e || 0)); if (p) m.position.set(...p); if (s) m.scale.set(...s); if (r) m.rotation.set(...r); m.receiveShadow = !!o.rs; (o.to || G).add(m); return m; };
  const box = new T.BoxGeometry(1, 1, 1), cyl = new T.CylinderGeometry(1, 1, 1, 10), sph = new T.IcosahedronGeometry(1, 2), cone = new T.ConeGeometry(1, 1, 7);
  // nền sân
  const fc = document.createElement('canvas'); fc.width = fc.height = 512; const f = fc.getContext('2d'); f.fillStyle = S.floor[3]; f.fillRect(0, 0, 512, 512);
  if (n === 2) for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { f.fillStyle = S.floor[(i * 2 + j * 5) % 3]; f.fillRect(j * 256 + 2 + (i % 2) * 90 - 90, i * 64 + 2, 252, 60); f.fillRect(j * 256 + 258 + (i % 2) * 90, i * 64 + 2, 252, 60); }
  else for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { f.fillStyle = S.floor[R() * 3 | 0]; f.fillRect(j * 64 + 2, i * 64 + 2, 60, 60); }
  const ft = new T.CanvasTexture(fc); ft.colorSpace = T.SRGBColorSpace; ft.wrapS = ft.wrapT = T.RepeatWrapping; ft.repeat.set(7, n === 2 ? 14.9 : 12.8); ft.anisotropy = 8;
  add(new T.PlaneGeometry(34, n === 2 ? 56 : 60), new T.MeshToonMaterial({ map: ft, gradientMap: grad }), [0, 0, n === 2 ? 24 : 22], null, [-Math.PI / 2, 0, 0], { rs: 1 });
  const lantern = (px, py, pz, s = 1, c = 0xe8301f) => { const l = new T.Group(); add(sph, c, null, [.34, .4, .34], null, { e: .75, to: l }); add(cyl, 0xffc53d, [0, .38, 0], [.16, .07, .16], null, { to: l, e: .3 }); add(cyl, 0xffc53d, [0, -.38, 0], [.16, .07, .16], null, { to: l, e: .3 }); add(cyl, 0xffc53d, [0, -.62, 0], [.03, .4, .03], null, { to: l, e: .3 }); l.position.set(px, py, pz); l.scale.setScalar(s); G.add(l); const ph = R() * 6; tickers.push(t => { l.rotation.z = Math.sin(t * 1.3 + ph) * .1; }); };
  const roof = (w, d, h, px, py, pz, col) => { // mái cong đầu đao
    const geo = new T.PlaneGeometry(2, 2, 24, 12), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i), av = Math.abs(v), au = Math.abs(u); p.setXYZ(i, u * w / 2 * (1 - (1 - av) * .22), h * Math.pow(1 - av, 1.35) + Math.pow(au, 6) * Math.pow(av, 3) * .95, v * d / 2); } geo.computeVertexNormals(); const m = lam(col); m.side = T.DoubleSide; add(geo, m, [px, py, pz]); add(box, 0xf0c060, [px, py + h, pz], [w * .8, .16, .22]); for (const s of [-1, 1]) add(cone, 0xf0c060, [px + s * w * .4, py + h + .3, pz], [.16, .6, .16], [0, 0, -s * .6]); for (let i = -11; i <= 11; i++) add(box, 0x7a2a1e, [px + i * w / 26, py - .02, pz + d / 2 - .02], [.1, .12, .12]); };
  if (n === 0) {
    add(sph, new T.MeshBasicMaterial({ color: 0xfff0c0, fog: false }), [7.5, 9, -58], [6, 6, .1]);
    add(box, 0x8a4a38, [0, .25, -11], [17, .5, 6]); add(box, 0x9c5844, [0, .12, -7.7], [6, .25, 1]);
    for (const px of [-7, -4.2, -1.5, 1.5, 4.2, 7]) for (const pz of [-8.6, -12]) add(cyl, 0xa81e1c, [px, 2.1, pz], [.24, 3.4, .24]); add(box, 0x5a1a16, [0, 2.1, -12.8], [15, 3.4, .3]); add(box, 0xd89a35, [0, 3.7, -8.6], [15.4, .34, .3], null, { e: .1 }); for (const px of [-2.85, 0, 2.85]) add(box, 0x7c2018, [px, 1.9, -12.5], [1.9, 2.8, .2]);
    roof(19, 9, 2.6, 0, 3.9, -10.5, 0x9c3b22); for (const px of [-5.6, -2.85, 2.85, 5.6]) lantern(px, 3, -8.2); add(box, 0xffc53d, [0, 3.05, -8.4], [2, .7, .1], null, { e: .2 });
    for (const [px, pz, s] of [[-13, -12, 1.3], [13.5, -13, 1.5], [-18, -18, 1.8], [19, -19, 1.7]]) { add(cyl, 0x5b3424, [px, 1.8 * s, pz], [.45 * s, 3.6 * s, .45 * s]); for (let i = 0; i < 6; i++) add(sph, i % 2 ? 0x8a6a24 : 0xa67c2c, [px + (R() - .5) * 3.4 * s, (3.8 + R() * 1.6) * s, pz + (R() - .5) * 2], [1.5 * s, 1.1 * s, 1.3 * s]); }
    for (let i = 0; i < 9; i++) add(cone, 0xc8573a, [-36 + i * 9 + R() * 3, 2, -44 - R() * 6], [9, 9 + R() * 7, 6]); for (const px of [-9.6, 9.6]) { add(cyl, 0x4a1a16, [px, 2.6, -4.5], [.1, 5.2, .1]); add(box, 0xffc53d, [px + (px < 0 ? .75 : -.75), 3.6, -4.5], [1.2, 2.6, .05], null, { e: .15 }); add(box, 0xa81e1c, [px + (px < 0 ? .75 : -.75), 3.6, -4.46], [.8, 2.1, .05]); }
  } else if (n === 1) {
    const N = 150, im = new T.InstancedMesh(cyl, lam(0x6f9a3c), N), lf = new T.InstancedMesh(sph, lam(0x86b548), 220), q = new T.Object3D(), c = new T.Color(); for (let i = 0; i < N; i++) { const z = -6.5 - R() * 14, h = 11; q.position.set((R() - .5) * 44, h / 2, z); q.scale.set(.13 + R() * .06, h, .13); q.rotation.set(0, 0, (R() - .5) * .1); q.updateMatrix(); im.setMatrixAt(i, q.matrix); im.setColorAt(i, c.setHSL(.24 + R() * .05, .45, .55 + R() * .3)); } for (let i = 0; i < 220; i++) { q.position.set((R() - .5) * 46, 4.6 + R() * 7, -6.5 - R() * 14); q.scale.set(1 + R(), .3 + R() * .3, .7); q.rotation.set(R(), R() * 6, R() - .5); q.updateMatrix(); lf.setMatrixAt(i, q.matrix); lf.setColorAt(i, c.setHSL(.24 + R() * .06, .5, .6 + R() * .4)); } im.frustumCulled = lf.frustumCulled = false; G.add(im, lf);
    add(new T.PlaneGeometry(80, 30), 0x7f9c4c, [0, -.05, -18], null, [-Math.PI / 2, 0, 0]); for (const px of [-6.5, 6.5]) { add(box, 0x8d9080, [px, .6, -5.6], [1, 1.2, 1]); add(box, 0xa6a894, [px, 1.6, -5.6], [.75, .8, .75]); add(box, 0xffe9a0, [px, 1.6, -5.2], [.4, .45, .06], null, { e: .9 }); add(cone, 0x7a7e6e, [px, 2.3, -5.6], [1, .7, 1], [0, .4, 0]); } for (let i = 0; i < 14; i++) add(sph, i % 2 ? 0x5f8a3a : 0x8a9080, [(R() - .5) * 26, .1, -6 - R() * 2], [.5 + R() * .6, .4 + R() * .3, .5]);
  } else {
    add(sph, new T.MeshBasicMaterial({ color: 0xfff6d6, fog: false }), [-9, 13, -58], [4.4, 4.4, .1]); add(new T.PlaneGeometry(120, 60), new T.MeshToonMaterial({ color: 0x24457c, gradientMap: grad }), [0, -.7, -28], null, [-Math.PI / 2, 0, 0]); for (let i = 0; i < 26; i++) { const m = add(box, new T.MeshBasicMaterial({ color: 0xbfd4ff, transparent: true, opacity: .5 }), [-9 + (R() - .5) * 13, -.66, -8 - i * 1.5], [1 + R() * 3, .01, .07]); const b = m.scale.x, ph = R() * 6; tickers.push(t => { m.scale.x = b * (.7 + .3 * Math.sin(t * 1.5 + ph)); }); }
    for (let i = 0; i < 12; i++) add(cone, 0x1d2f60, [-44 + i * 8, 1.5, -50 - R() * 6], [8, 8 + R() * 9, 5]); for (let i = -4; i <= 4; i++) { add(cyl, 0x4d3226, [i * 2.6, .55, -3.9], [.13, 1.5, .13]); if (i < 4) add(cyl, 0x7a5a3a, [i * 2.6 + 1.3, 1, -3.9], [.05, 2.6, .05], [0, 0, Math.PI / 2]); } for (const px of [-7.8, -2.6, 2.6, 7.8]) { add(cyl, 0x4d3226, [px, 1.9, -3.9], [.09, 3.8, .09]); add(box, 0x4d3226, [px + .35, 3.7, -3.9], [.8, .09, .09]); lantern(px + .7, 3, -3.9, .9, 0xff7a2a); }
    for (let i = 0; i < 16; i++) { const px = (R() - .5) * 34, pz = -9 - R() * 22, l = new T.Group(); add(box, 0xffa63d, [0, .3, 0], [.5, .5, .5], null, { e: 1, to: l }); add(cyl, 0xe05a8a, [0, 0, 0], [.6, .12, .6], null, { e: .3, to: l }); l.position.set(px, -.6, pz); G.add(l); const ph = R() * 6; tickers.push(t => { l.position.y = -.6 + Math.sin(t + ph) * .07; l.position.x = px + Math.sin(t * .2 + ph) * .6; }); }
    const b = new T.Group(); add(sph, 0x3a241c, [0, 0, 0], [3.4, .6, .9], null, { to: b }); add(cyl, 0x8a5a34, [0, .9, 0], [.8, 2.6, .8], [0, 0, Math.PI / 2], { to: b }); b.position.set(7, -.4, -13); G.add(b); tickers.push(t => { b.position.y = -.4 + Math.sin(t * .8) * .08; b.rotation.z = Math.sin(t * .6) * .03; });
  }
}
export const stageTick = t => { for (const k of tickers) k(t); };

// ---------- Khung va chạm (chế độ luyện tập) ----------
const bx = [], BC = { hurt: 0x37e07a, inv: 0x4fb8ff, hit: 0xff2b2b, push: 0xffe14a, grab: 0xd05cff };
export function boxes(list) {
  while (bx.length < list.length) { const g = new T.PlaneGeometry(1, 1), m = new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, opacity: .24, depthTest: false, depthWrite: false, fog: false, side: T.DoubleSide })), l = new T.LineSegments(new T.EdgesGeometry(g), new T.LineBasicMaterial({ depthTest: false, fog: false, transparent: true })); m.renderOrder = 50; l.renderOrder = 51; m.add(l); m.l = l; scene.add(m); bx.push(m); }
  bx.forEach((m, i) => { const b = list[i]; m.visible = !!b; if (!b) return; const [k, r] = b; m.position.set((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, 0); m.scale.set(r[1] - r[0], r[3] - r[2], 1); m.material.color.set(BC[k]); m.material.opacity = k === 'push' ? .06 : k === 'hit' ? .42 : .22; m.l.material.color.set(BC[k]); });
}

// ---------- Máy quay ----------
export const camReset = () => { cam.x = 0; };
const cam = { x: 0, y: 1.6, d: 12, tr: 0, t: 0 }, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
// rung theo "trauma": mỗi cú va chạm cộng dồn 0..1, biên độ = trauma bình phương, tắt dần đều.
// Cú nhẹ gần như không rung, cú nặng dồn dập thì rung mạnh. Nhiễu mượt nên không bị giật ngẫu nhiên.
export const shake = v => { cam.tr = Math.min(1, cam.tr + v); };
const wob = (t, k) => Math.sin(t * 31 + k * 7.1) * .5 + Math.sin(t * 53 + k * 3.7) * .3 + Math.sin(t * 83 + k * 11.3) * .2;
export function camera3(a, b, dt, zoom) {
  const asp = camera.aspect, tan = Math.tan(Math.PI / 12), sep = Math.abs(a.x - b.x), port = asp < 1; let W = Math.max(port ? 5.4 : 7.4, sep + (port ? 2.4 : 4.2)), x = (a.x + b.x) / 2, y = 1.55 + Math.max(a.y, b.y) * .28, d = Math.max(7.6, W / (2 * tan * asp));
  if (zoom) { x = zoom.x + zoom.dir * .6; d *= .62; y = 1.35; } const lim = Math.max(0, 8.6 - W / 2); x = Math.max(-lim, Math.min(lim, x)); if (port) y -= .8;
  const k = 1 - Math.exp(-dt * (zoom ? 14 : 6)); cam.x += (x - cam.x) * k; cam.y += (y - cam.y) * k; cam.d += (d - cam.d) * k; cam.t += dt; cam.tr = Math.max(0, cam.tr - dt * 1.7); const s = calm ? 0 : cam.tr * cam.tr;
  camera.position.set(cam.x + wob(cam.t, 0) * s * .42, cam.y + .45 + wob(cam.t, 1) * s * .36, cam.d); camera.lookAt(cam.x + wob(cam.t, 2) * s * .16, cam.y - .05, 0); camera.rotateZ(wob(cam.t, 3) * s * .035); sun.target.position.x = cam.x; 
}
export function camPose(x, y, d, ly = y) { camera.position.set(x, y, d); camera.lookAt(x, ly, 0); cam.x = x; cam.y = y - .45; cam.d = d; }
export const draw = () => renderer.render(scene, camera);
export { total };

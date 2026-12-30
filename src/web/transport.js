// Kết nối online không cần tài khoản.
// 1) Hai máy tìm thấy nhau qua trạm MQTT công cộng, theo mã phòng.  2) Nối thẳng bằng WebRTC.
// 3) Nếu mạng chặn nối thẳng thì tiếp tục gửi nút bấm qua trạm.  Mọi gói qua trạm đều mã hóa bằng khóa tạo từ mã phòng.
export const WEB = true, CODE_LEN = 6, WAIT = 15000;
export const HELP = 'Không kết nối được máy chủ ghép phòng. Kiểm tra mạng rồi tải lại trang. Một số mạng công ty chặn loại kết nối này.';
const BROKERS = window.__brokers || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const ICE = window.__ice || [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const te = new TextEncoder(), td = new TextDecoder(), rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(v => v.toString(16).padStart(2, '0')).join('');

// ---- MQTT 3.1.1 tối giản: chỉ QoS 0 ----
class Mqtt {
  constructor(url, onState, onMsg) { Object.assign(this, { url, onState, onMsg, up: false, subs: new Set(), tries: 0 }); this.open(); }
  open() {
    let ws; try { ws = new WebSocket(this.url, 'mqtt'); } catch { return; } this.ws = ws; ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0);
    ws.onopen = () => { const id = this.str('vd' + rid()); this.pkt(0x10, [...this.str('MQTT'), 4, 2, 0, 30, ...id]); };
    ws.onmessage = e => { const a = new Uint8Array(e.data), b = new Uint8Array(this.buf.length + a.length); b.set(this.buf); b.set(a, this.buf.length); this.buf = b; this.parse(); };
    ws.onclose = () => { clearInterval(this.pi); const was = this.up; this.up = false; if (was) this.onState(); if (++this.tries < 30) setTimeout(() => this.open(), Math.min(15000, 1000 * 1.6 ** this.tries)); };
  }
  str(s) { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  pkt(h, body) { if (this.ws.readyState !== 1) return; const L = []; let n = body.length; do { let d = n % 128; n = n / 128 | 0; if (n) d |= 128; L.push(d); } while (n); const o = new Uint8Array(1 + L.length + body.length); o[0] = h; o.set(L, 1); o.set(body, 1 + L.length); this.ws.send(o); }
  parse() {
    for (;;) {
      const b = this.buf; let i = 1, n = 0, m = 1; for (;;) { if (i >= b.length) return; const d = b[i++]; n += (d & 127) * m; m *= 128; if (!(d & 128)) break; if (i > 5) return this.ws.close(); }
      if (n > 65536) return this.ws.close(); if (b.length < i + n) return; const p = b.subarray(i, i + n), t = b[0] >> 4; this.buf = b.slice(i + n);
      if (t === 2) { if (p[1]) return this.ws.close(); this.up = true; this.tries = 0; this.pi = setInterval(() => this.pkt(0xc0, []), 20000); for (const s of this.subs) this.sub(s); this.onState(); }
      else if (t === 3) { const l = p[0] << 8 | p[1]; this.onMsg(td.decode(p.subarray(2, 2 + l)), p.slice(2 + l)); }
    }
  }
  sub(t) { this.subs.add(t); if (this.up) this.pkt(0x82, [0, 1, ...this.str(t), 0]); }
  unsub(t) { this.subs.delete(t); if (this.up) this.pkt(0xa2, [0, 2, ...this.str(t)]); }
  pub(t, data) { if (!this.up) return; const h = this.str(t), o = new Uint8Array(h.length + data.length); o.set(h); o.set(data, h.length); this.pkt(0x30, o); }
}

const rooms = new Map(), hooks = []; let links = [];
const anyUp = () => links.some(l => l.up);
async function keys(name) { // chủ đề và khóa đều suy ra từ mã phòng
  const k = await crypto.subtle.importKey('raw', te.encode(name), 'PBKDF2', false, ['deriveBits']), b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('vo-dai-bat-tuong/1'), iterations: 200000 }, k, 384));
  return { topic: 'vodaibattuong/1/' + [...b.subarray(32)].map(v => v.toString(16).padStart(2, '0')).join(''), key: await crypto.subtle.importKey('raw', b.subarray(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}

class Room {
  constructor(name, k) {
    this.name = name; Object.assign(this, k); this.me = rid(); this.pres = {}; this.n = 0; this.on = true; this.hs = []; this.pc = new Map(); this.dirty = true; this.lastMq = 0; this.lastAll = 0;
    this.peersMap = new Map([[this.me, this.rec(this.me, true)]]); for (const l of links) l.sub(this.topic);
    this.timer = setInterval(() => this.flush(), 33); this.gc = setInterval(() => { const t = performance.now(); for (const [id, p] of this.peersMap) if (id !== this.me && t - p.at > 9000) this.drop(id); }, 1000);
    this.bye = () => this.leave(); addEventListener('pagehide', this.bye); this.mq({ t: 'hi' });
  }
  rec(id, self) { return { peer: id, sameTab: !!self, isMe: !!self, kind: 'viewer', by: null, guest: false, presence: {}, seq: 0, at: performance.now() }; }
  async mq(o) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, te.encode(JSON.stringify({ f: this.me, ...o })))), d = new Uint8Array(12 + c.length); d.set(iv); d.set(c, 12); for (const l of links) l.pub(this.topic, d); }
  async raw(d) { if (d.length > 60000) return; let m; try { m = JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, this.key, d.subarray(12)))); } catch { return; } this.got(m, false); }
  got(m, direct) {
    if (!this.on || !m || typeof m.f !== 'string' || m.f === this.me || m.f.length > 20) return;
    if (m.t === 'bye') return this.drop(m.f);
    if (m.t === 'sig') { if (m.to === this.me) this.signal(m.f, m.s); return; }
    let p = this.peersMap.get(m.f); const isNew = !p; if (isNew) { if (this.peersMap.size > 6 || this.gone?.has(m.f)) return; p = this.rec(m.f); this.peersMap.set(m.f, p); this.dirty = true; this.lastMq = 0; }
    p.at = performance.now(); if (direct) p.dc = p.at; if (m.t === 'hi') { this.dirty = true; this.lastMq = 0; }
    if (m.t === 'p' && m.n > p.seq && m.p && typeof m.p === 'object') { p.seq = m.n; this.peersMap.set(m.f, { ...p, presence: m.p }); }
    if (isNew && this.me < m.f) this.call(m.f); this.fire();
  }
  drop(id) { if (id === this.me || !this.peersMap.delete(id)) return; const c = this.pc.get(id); if (c) { clearTimeout(c.re); try { c.pc.close(); } catch {} this.pc.delete(id); } this.fire(); }
  fire() { const peers = [...this.peersMap.values()]; for (const h of this.hs) h({ peers, joined: [], left: [], updated: peers }); }
  flush() { // gửi trạng thái mới nhất: 30 lần/giây nếu nối thẳng, 20 lần/giây qua trạm
    const t = performance.now(), others = [...this.peersMap.keys()].filter(i => i !== this.me); if (!this.dirty && t - this.lastAll < 1000) return;
    const open = others.filter(i => this.pc.get(i)?.dc?.readyState === 'open'), all = others.length && open.length === others.length;
    // chỉ tin đường thẳng khi cũng đang nhận được từ nó
    const live = all && others.every(i => t - (this.peersMap.get(i).dc || 0) < 1500), m = { f: this.me, t: 'p', n: this.n + 1, p: this.pres }; let sent = false;
    if (open.length) { const s = JSON.stringify(m); for (const i of open) { const d = this.pc.get(i).dc; if (d.bufferedAmount < 60000) try { d.send(s); sent = true; } catch {} } }
    if (t - this.lastMq > (live ? 3000 : 48)) { this.lastMq = t; this.mq({ t: 'p', n: m.n, p: this.pres }); sent = true; }
    if (sent) { this.n++; this.dirty = false; this.lastAll = t; }
  }
  // ---- WebRTC: gom đủ địa chỉ rồi gửi một lần cho gọn ----
  mkpc(id) { const old = this.pc.get(id); if (old) { clearTimeout(old.re); try { old.pc.close(); } catch {} } const c = { pc: new RTCPeerConnection({ iceServers: ICE }) }; this.pc.set(id, c); return c; }
  bind(id, c, dc) { c.dc = dc; dc.onopen = () => { this.dirty = true; }; dc.onmessage = e => { if (typeof e.data !== 'string' || e.data.length > 8000) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m.f === id && m.t === 'p') this.got(m, true); }; }
  gathered(pc) { return new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); setTimeout(r, 2500); pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r()); }); }
  async call(id, tries = 0) {
    if (!window.RTCPeerConnection || !this.on || !this.peersMap.has(id) || tries > 4) return;
    try { const c = this.mkpc(id), v = rid(); c.v = v; this.bind(id, c, c.pc.createDataChannel('k', { ordered: false, maxRetransmits: 0 })); await c.pc.setLocalDescription(await c.pc.createOffer()); await this.gathered(c.pc); if (this.pc.get(id) !== c) return; this.mq({ t: 'sig', to: id, s: { v, d: { type: 'offer', sdp: c.pc.localDescription.sdp } } }); c.re = setTimeout(() => { if (c.dc.readyState !== 'open') this.call(id, tries + 1); }, 7000); } catch (e) { console.warn('p2p', e); }
  }
  async signal(id, s) {
    if (!window.RTCPeerConnection || !s || !s.d || typeof s.d.sdp !== 'string') return;
    try {
      if (s.d.type === 'offer') { if (this.pc.get(id)?.v === s.v) return; const c = this.mkpc(id); c.v = s.v; c.pc.ondatachannel = e => this.bind(id, c, e.channel); await c.pc.setRemoteDescription({ type: 'offer', sdp: s.d.sdp }); await c.pc.setLocalDescription(await c.pc.createAnswer()); await this.gathered(c.pc); this.mq({ t: 'sig', to: id, s: { v: s.v, d: { type: 'answer', sdp: c.pc.localDescription.sdp } } }); }
      else if (s.d.type === 'answer') { const c = this.pc.get(id); if (c && c.v === s.v && c.pc.signalingState === 'have-local-offer') await c.pc.setRemoteDescription({ type: 'answer', sdp: s.d.sdp }); }
    } catch (e) { console.warn('p2p', e); }
  }
  direct() { return [...this.pc.values()].some(c => c.dc?.readyState === 'open'); }
  // ---- cùng cách gọi với kênh room của claude.ai ----
  presence(o) { this.pres = { ...this.pres, ...o }; for (const k in this.pres) if (this.pres[k] === null) delete this.pres[k]; this.peersMap.set(this.me, { ...this.peersMap.get(this.me), presence: this.pres }); this.dirty = true; return Promise.resolve(); }
  onPeers(h) { this.hs.push(h); setTimeout(() => this.fire()); return () => { this.hs = this.hs.filter(x => x !== h); }; }
  leave() { if (!this.on) return Promise.resolve(); this.on = false; clearInterval(this.timer); clearInterval(this.gc); removeEventListener('pagehide', this.bye); rooms.delete(this.topic); return this.mq({ t: 'bye' }).then(() => { for (const c of this.pc.values()) { clearTimeout(c.re); c.pc.close(); } for (const l of links) l.unsub(this.topic); }); }
}
export async function openRoom() {
  if (!window.WebSocket || !window.crypto?.subtle) return null;
  links = BROKERS.map(u => new Mqtt(u, () => { for (const h of hooks) h(anyUp()); for (const r of rooms.values()) { r.mq({ t: 'hi' }); } }, (t, d) => rooms.get(t)?.raw(d)));
  return { presence: () => Promise.resolve(), onPeers: () => () => {}, onConnection(h) { hooks.push(h); if (anyUp()) h(true); return () => {}; }, async join(name) { const k = await keys(name), r = new Room(name, k); rooms.set(r.topic, r); return r; } };
}

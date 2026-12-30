// Phòng online: tìm phòng, ghép hai người, đo độ trễ, chuyển gói nút bấm.
import { CHARS } from './chars.js';
import { openRoom, CODE_LEN, WAIT } from './transport.js';
export const VER = 7; // tăng khi đổi luật: hai máy khác bản thì không ghép
const CODE = new RegExp(`^[a-z0-9]{${CODE_LEN}}$`), LET = 'abcdefghjkmnpqrstuvwxyz23456789', now = () => Math.round(performance.now());
export class Online {
  constructor(ui) { this.ui = ui; this.status = 'load'; this.rooms = []; this.opp = null; this.oppId = null; this.me = {}; this.rtt = 0; this.playing = null; this.last = null; this.seen = 0; }
  async init() {
    if (this.room !== undefined) return; this.room = null; const slow = setTimeout(() => { if (this.status === 'load') this.set('none'); }, 15000);
    try { this.room = await openRoom(); } catch { this.room = null; }
    if (!this.room) { clearTimeout(slow); return this.set('none'); }
    const dead = () => { this.set('none'); };
    this.room.onPeers(c => { this.rooms = c.peers.filter(p => !p.sameTab && typeof p.presence.host === 'string' && CODE.test(p.presence.host)).map(p => p.presence.host); this.ui(); }, dead);
    this.room.onConnection(on => { if (on) { clearTimeout(slow); if (this.status === 'load' || this.status === 'none') this.set('lobby'); } }, dead);
  }
  set(s) { this.status = s; this.ui(); }
  async create() { let c = ''; const r = crypto.getRandomValues(new Uint8Array(CODE_LEN)); for (const v of r) c += LET[v % LET.length]; await this.enter(c, 'h'); }
  async join(c) { c = c.replace(/[^a-z0-9]/gi, '').toLowerCase(); if (!CODE.test(c)) { this.err = `Mã phòng gồm ${CODE_LEN} chữ hoặc số.`; return this.ui(); } await this.enter(c, 'g'); }
  async enter(code, role) {
    if (!this.room || this.busy) return; this.busy = true; this.err = '';
    try {
      const R = await this.room.join('vd-' + code); this.R = R; this.code = code; this.role = role; this.opp = null; this.oppId = null; this.full = false; this.rtt = 0; this.me = {}; this.lastId = null; this.seen = now(); this.t0 = now();
      if (role === 'h') this.room.presence({ host: code }).catch(() => {});
      this.offs = [R.onPeers(c => this.peers(c), () => this.lost('Phòng đã đóng.'))]; this.set('room'); this.put({ v: VER, role, id: Math.random().toString(36).slice(2, 10) });
      this.ping = setInterval(() => { if (this.role === 'g' && !this.oppId && now() - this.t0 > WAIT) return this.lost('Không tìm thấy phòng này. Kiểm tra lại mã.'); if (!this.playing) this.put({ pg: now(), e: this.echo ? [this.echo[0], now() - this.echo[1]] : null }); this.ui(); }, 500);
    } catch (e) { this.err = 'Không vào được phòng. Hãy thử lại.'; this.ui(); }
    this.busy = false;
  }
  put(o) { Object.assign(this.me, o); this.R?.presence(o).catch(() => {}); }
  peers(c) {
    const want = this.role === 'h' ? 'g' : 'h', all = c.peers.filter(p => !p.sameTab && p.presence.role === want);
    let o = all.find(p => p.peer === this.oppId);
    if (!o && this.oppId) { this.oppId = null; this.opp = null; if (this.playing) return this.lost('Đối thủ đã rời phòng.'); if (this.role === 'g') return this.lost('Chủ phòng đã đóng phòng.'); this.put({ opp: null, rdy: false }); if (this.role === 'h') this.room.presence({ host: this.code }).catch(() => {}); }
    if (!o && all.length) { o = all[0]; this.oppId = o.peer; if (this.role === 'h') { this.put({ opp: o.peer }); this.room.presence({ host: null }).catch(() => {}); } }
    if (!o) return this.ui();
    const p = o.presence; if (p.v !== undefined && p.v !== VER) return this.lost('Hai máy đang mở hai bản game khác nhau. Cả hai hãy tải lại bản mới nhất.'); this.opp = p; this.seen = now();
    if (this.role === 'g') { const mine = c.peers.find(q => q.sameTab); this.full = !!(p.opp && mine && p.opp !== mine.peer); if (this.full) return this.lost('Phòng này đã đủ hai người.'); }
    if (Number.isFinite(p.pg) && (!this.echo || this.echo[0] !== p.pg)) this.echo = [p.pg, now()];
    if (Array.isArray(p.e) && p.e[0] !== this.lastE) { this.lastE = p.e[0]; const r = now() - p.e[0] - p.e[1]; if (r >= 0 && r < 5000) this.rtt = this.rtt ? this.rtt * .7 + r * .3 : r; }
    if (this.playing) { if (p.k && p.k.id === this.playing) this.onPacket?.(p.k); }
    else this.tryStart();
    if (!this.playing) this.ui();
  }
  tryStart() {
    const p = this.opp; if (!p || !this.me.rdy) return; const ok = v => Number.isInteger(v) && v >= 0 && v < CHARS.length;
    if (this.role === 'h') { if (p.rdy && ok(p.c)) { const st = { id: Math.random().toString(36).slice(2, 10), c: [this.me.c, p.c], stage: this.me.stage | 0, d: Math.max(2, Math.min(6, Math.ceil(this.rtt / 2 / 16.7 / 2))) }; this.begin(st, 0); this.put({ st }); } }
    else { const st = p.st; if (st && st.id !== this.lastId && typeof st.id === 'string' && Array.isArray(st.c) && ok(st.c[0]) && ok(st.c[1])) this.begin({ id: st.id, c: [st.c[0], st.c[1]], stage: Math.max(0, Math.min(2, st.stage | 0)), d: Math.max(2, Math.min(6, st.d | 0)) }, 1); }
  }
  begin(st, side) { this.playing = this.lastId = st.id; this.seen = now(); this.put({ rdy: false, k: null }); this.onStart(st, side); }
  send(k) { this.put({ k: { id: this.playing, ...k } }); }
  stale() { return this.playing && now() - this.seen > 7000; }
  end() { this.playing = null; } // giữ gói cuối để máy kia tính xong trận
  ready(c, stage, v) { this.put({ c, stage, rdy: v }); this.tryStart(); this.ui(); }
  lost(msg) { const was = this.playing; this.err = msg; this.leave(true); this.onLost?.(msg, !!was); }
  leave(keep) { clearInterval(this.ping); for (const f of this.offs || []) f(); this.offs = []; this.R?.leave().catch(() => {}); if (this.role === 'h') this.room?.presence({ host: null }).catch(() => {}); this.R = null; this.opp = this.oppId = this.playing = this.echo = null; this.role = null; if (!keep) this.err = ''; if (this.status === 'room') this.set('lobby'); }
}

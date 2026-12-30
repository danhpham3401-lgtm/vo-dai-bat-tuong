// Đồng bộ hai máy kiểu rollback: đoán nút của đối thủ, nhận nút thật thì tua lại và tính lại.
// Mỗi gói tin chứa mọi nút đối thủ chưa xác nhận, nên mất gói giữa chừng cũng không sao.
import { cloneMatch, stepMatch, hashMatch } from './match.js';
const MAX_BACK = 14, HASH_EVERY = 60;
export class Session {
  constructor(M, side, delay) {
    this.M = M; this.side = side; this.delay = delay; this.frame = 0; this.L = new Array(delay).fill(0); this.R = []; this.ack = 0;
    this.used = []; this.saves = new Map(); this.back = -1; this.rFrame = 0; this.rAdv = 0; this.hashes = new Map(); this.desync = false; this.stalled = 0; this.skip = 0; this.maxBack = 0;
  }
  // nhận gói {f: khung đầu, s: chuỗi hex 3 ký tự mỗi khung, a: đã nhận của ta tới đâu, n: khung hiện tại, d: độ lệch, h: [khung, mã băm]}
  recv(k) {
    if (!k || typeof k.s !== 'string' || !Number.isInteger(k.f) || k.f < 0 || k.s.length > 900) return;
    for (let i = 0; i * 3 + 3 <= k.s.length; i++) { const f = k.f + i; if (f !== this.R.length) continue; const v = parseInt(k.s.substr(i * 3, 3), 16); if (!(v >= 0)) return; this.R.push(v); if (f < this.frame && this.used[f] !== v && (this.back < 0 || f < this.back)) this.back = f; }
    if (Number.isInteger(k.a)) this.ack = Math.max(this.ack, Math.min(k.a, this.L.length)); if (Number.isInteger(k.n) && k.n >= this.rFrame) { this.rFrame = k.n; this.rAdv = +k.d || 0; }
    if (Array.isArray(k.h) && this.hashes.has(k.h[0]) && this.hashes.get(k.h[0]) !== k.h[1]) this.desync = true;
  }
  packet() {
    const f = Math.max(this.ack, this.L.length - 280); let s = ''; for (let i = f; i < this.L.length; i++) s += this.L[i].toString(16).padStart(3, '0');
    return { f, s, a: this.R.length, n: this.frame, d: this.frame - this.rFrame, h: this.lastHash || null };
  }
  _step(cb) {
    const f = this.frame, r = f < this.R.length ? this.R[f] : (this.R.length ? this.R[this.R.length - 1] : 0) & ~(16 | 32 | 64 | 128 | 256 | 512 | 2048);
    this.used[f] = r; this.saves.set(f, cloneMatch(this.M)); this.saves.delete(f - MAX_BACK - 4);
    if (this.side) stepMatch(this.M, r, this.L[f]); else stepMatch(this.M, this.L[f], r); this.frame++; cb(f, this.M);
  }
  // trả về false nếu phải chờ đối thủ
  tick(bits, cb) {
    if (this.back >= 0) { const to = this.frame; this.maxBack = Math.max(this.maxBack, to - this.back); this.M = this.saves.get(this.back); this.frame = this.back; this.back = -1; while (this.frame < to) this._step(cb); }
    this._hash();
    if (this.frame - this.R.length >= MAX_BACK) { this.stalled++; return false; } this.stalled = 0;
    // bên nào chạy nhanh hơn thì nhường một khung
    const adv = (this.frame - this.rFrame - this.rAdv) / 2; if (adv > 1.5 && ++this.skip % 6 === 0) return true;
    if (this.L.length <= this.frame + this.delay) this.L.push(bits); this._step(cb); return true;
  }
  _hash() { const c = Math.min(this.R.length, this.frame - 1), f = Math.floor(c / HASH_EVERY) * HASH_EVERY; if (f > 0 && !this.hashes.has(f) && this.saves.has(f)) { const h = hashMatch(this.saves.get(f)); this.hashes.set(f, h); this.hashes.delete(f - 600); this.lastHash = [f, h]; } }
}

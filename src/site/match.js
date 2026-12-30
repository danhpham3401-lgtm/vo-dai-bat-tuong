// Cả một trận (nhiều hiệp) dưới dạng trạng thái thuần: cùng đầu vào thì mọi máy cho cùng kết quả.
import { mkGame, step, cloneGame, hashGame } from './engine.js';
export const mkMatch = (c1, c2, train = false) => ({ c: [c1, c2], wins: [0, 0], round: 1, phase: 'intro', pt: 0, winner: null, train, g: mkGame(c1, c2) });
export const cloneMatch = M => ({ ...M, c: M.c, wins: M.wins.slice(), g: cloneGame(M.g) });
export const hashMatch = M => (hashGame(M.g) ^ (M.round * 7919 + M.pt * 31 + M.wins[0] * 3 + M.wins[1] * 5 + M.phase.length)) >>> 0;
export function stepMatch(M, a, b) {
  const g = M.g; M.pt++;
  if (M.phase === 'intro') { g.ev.length = 0; if (M.pt >= 72) { M.phase = 'fight'; M.pt = 0; } return; }
  if (M.phase !== 'fight') a = b = 0;
  step(g, a, b);
  if (M.train) return;
  if (M.phase === 'fight' && g.over !== null) {
    M.winner = g.over; M.phase = 'ko'; M.pt = 0; if (M.winner < 2) M.wins[M.winner]++; else { M.wins[0]++; M.wins[1]++; }
  } else if (M.phase === 'ko' && M.pt >= 150) {
    if (Math.max(...M.wins) >= 2) { M.phase = 'done'; M.pt = 0; } else { const [p, q] = g.f; M.g = mkGame(M.c[0], M.c[1], p.form ? 0 : p.meter, q.form ? 0 : q.meter); M.g.f[0].motion = p.motion; M.g.f[1].motion = q.motion; M.round++; M.phase = 'intro'; M.pt = 0; M.winner = null; }
  }
}

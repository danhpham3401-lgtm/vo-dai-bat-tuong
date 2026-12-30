// Âm thanh tổng hợp trực tiếp, không cần tệp ngoài.
let ac, out, mus, noise, on = true, timer = 0, beat = 0, nextT = 0;
export const isOn = () => on;
export function unlock() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    out = ac.createGain(); out.gain.value = on ? .5 : 0; const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination); mus = ac.createGain(); mus.gain.value = .32; mus.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; nextT = ac.currentTime + .1; timer = setInterval(sched, 60); }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
}
export function toggle() { on = !on; if (out) out.gain.value = on ? .5 : 0; return on; }
const env = (g, t, v, d) => { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); };
function tone(f0, f1, d, v, type = 'sine', t = ac.currentTime, to = out) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); env(g, t, v, d); o.connect(g); g.connect(to); o.start(t); o.stop(t + d + .02); }
function hiss(f, q, d, v, type = 'bandpass', t = ac.currentTime, to = out, f1) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, v, d); s.connect(b); b.connect(g); g.connect(to); s.start(t, Math.random() * .4, d + .02); }
export const sfx = (n, h) => { if (!ac || !on) return; ({
  hit() { tone(h ? 190 : 260, 45, h ? .22 : .13, h ? .9 : .6); hiss(h ? 1400 : 2200, .7, h ? .14 : .08, .7); },
  block() { tone(900, 500, .07, .22, 'square'); hiss(3200, 2, .07, .4); }, form() { [110, 165, 220, 330].forEach((f, i) => tone(f, f * 4, .9, .3, 'sawtooth', ac.currentTime + i * .05)); hiss(200, .6, 1, .7, 'lowpass', undefined, out, 7000); tone(60, 30, .8, .9, 'sine', ac.currentTime + .4); }, beam() { tone(90, 60, 1, .6, 'sawtooth'); tone(720, 380, .9, .2, 'square'); hiss(1500, .5, 1, .6, 'bandpass', undefined, out, 600); }, parry() { [1320, 1980, 2640].forEach((f, i) => tone(f, f * .99, .5 - i * .1, .3 / (i + 1), 'triangle')); hiss(5000, 1, .12, .5); }, swing() { hiss(700, 1.4, .13, .22, 'bandpass', undefined, out, 2400); },
  fire() { hiss(500, .8, .35, .5, 'lowpass', undefined, out, 1800); tone(180, 420, .2, .2, 'triangle'); }, bolt() { tone(1200, 300, .09, .3, 'triangle'); hiss(4000, 1, .06, .35); }, ice() { [1500, 2100, 2800].forEach((f, i) => tone(f, f * .8, .25, .1, 'triangle', ac.currentTime + i * .03)); }, ghost() { tone(420, 190, .4, .2, 'sine'); tone(431, 180, .4, .15, 'triangle'); },
  super() { tone(80, 640, .4, .4, 'sawtooth'); hiss(300, .6, .5, .5, 'lowpass', undefined, out, 6000); }, fall() { tone(110, 40, .2, .7); hiss(300, .7, .15, .4, 'lowpass'); }, jump() { tone(220, 420, .1, .12); }, ui() { tone(620, 880, .07, .2, 'triangle'); }, ok() { tone(523, 523, .1, .22, 'triangle'); tone(784, 784, .2, .22, 'triangle', ac.currentTime + .08); },
  gong() { [98, 147, 211, 263].forEach((f, i) => tone(f, f * .985, 1.8 - i * .3, .35 / (i + 1))); hiss(900, .5, .3, .2); }, ko() { tone(160, 30, .7, 1); hiss(900, .5, .5, .8, 'lowpass', undefined, out, 100); }, grab() { hiss(900, 1, .1, .4); tone(200, 120, .1, .4); },
}[n] || (() => {}))(); };
let hot = false; export const setHot = v => { hot = v; };
const P = [146.8, 174.6, 196, 220, 261.6, 293.7, 349.2], MEL = [0, -1, 3, -1, 2, 3, -1, 0, -1, 2, -1, 1, 0, -1, -1, -1, 3, -1, 5, -1, 4, 3, -1, 2, -1, 3, 2, 1, 0, -1, -1, -1];
function sched() { if (!ac || ac.state !== 'running' || !on) { if (ac) nextT = Math.max(nextT, ac.currentTime + .1); return; } while (nextT < ac.currentTime + .2) { const s = beat % 32, t = nextT; if (hot) { if (s % 8 === 0 || s % 16 === 6 || s % 16 === 11) tone(95, 42, .28, .9, 'sine', t, mus); if (s % 8 === 4) { tone(170, 80, .16, .5, 'triangle', t, mus); hiss(1800, .8, .09, .3, 'bandpass', t, mus); } if (s % 2 === 0) hiss(7500, 1, .03, .14, 'highpass', t, mus); if (s % 4 === 0) tone(P[(beat >> 5) % 4 === 3 ? 2 : 0] / 2, P[0] / 2, .2, .4, 'triangle', t, mus); } const m = MEL[(s + ((beat >> 5) % 2) * 5) % 32]; if (m >= 0 && (hot || s % 2 === 0)) { tone(P[m] * 2, P[m] * 2, .32, .22, 'triangle', t, mus); tone(P[m] * 4, P[m] * 4, .12, .06, 'square', t, mus); } nextT += hot ? .115 : .17; beat++; } }

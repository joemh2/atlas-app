
import { Sky } from './sky.js';
const PHONE = matchMedia('(max-width: 720px)').matches || /iPhone|iPad|Android/.test(navigator.userAgent);
const LOOK = () => document.documentElement.dataset.look || 'meridian';
// The centre instrument. Concentric rings that turn at their own speeds, live CPU / GPU / memory arcs,
// a radial waveform that follows the voice, and a soft light behind it all. Drawn additively so it reads
// as projected light rather than paint. Idle it drifts; listening, thinking and speaking each move differently.

function rgb(h, fallback) {
  h = (h || '').trim() || fallback;
  if (h.startsWith('rgb')) return h.match(/[\d.]+/g).slice(0, 3).map(Number);
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;
const TAU = Math.PI * 2;
const BARS = 128;

export const core = {
  canvas: null, ctx: null, w: 0, h: 0, dpr: 1, raf: 0, state: 'boot', t0: performance.now(), stateT: 0,
  levelFn: () => 0, acc: [63, 210, 255], acc2: [168, 238, 255], ink: [223, 247, 255], bad: [255, 90, 106], dim: [126, 163, 180],
  rot: 0, rot2: 0, rot3: 0, lvl: 0, bars: new Float32Array(BARS), reduced: false, progress: null,
  data: { cpu: null, gpu: null, ram: null }, shown: { cpu: 0, gpu: 0, ram: 0 }, holo: true,

  init(canvas, levelFn) {
    if (this.canvas === canvas) return;
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.levelFn = levelFn || this.levelFn;
    this.t0 = performance.now();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize(); this.setTheme();
    if (!this._vis) { this._vis = true; document.addEventListener('visibilitychange', () => (document.hidden || this.sky ? this.stop() : this.start())); }
    if (!this.sky) this.start();
  },
  // 4.6: the celestial sphere (sky.js) takes over the centre in the new look; the classic instrument stays for Classic
  useSky(on) {
    if (on && !this.sky && this.canvas) {
      const wrap = this.canvas.parentElement;
      let cv = wrap.querySelector('#sky');
      if (!cv) { cv = document.createElement('canvas'); cv.id = 'sky'; cv.setAttribute('aria-hidden', 'true'); wrap.insertBefore(cv, this.canvas); }
      this.stop();
      this.sky = new Sky(cv, { levelFn: t => this.levelFn(t), state: this.state === 'boot' ? 'idle' : this.state });
      let n = 0;
      this.sky.onFrame = s => { if (PHONE || ++n % 2) return; wrap.style.setProperty('--core-glow', (0.55 + s.lvl * 0.45 * (s.p.speak + s.p.listen) + s.p.think * 0.15 - s.p.off * 0.35).toFixed(3)); };
    } else if (!on && this.sky) {
      this.sky.destroy(); this.sky.cv.remove(); this.sky = null;
      this.start();
    }
    if (this.sky) {
      const cs = getComputedStyle(document.documentElement);
      this.sky.setColors({ col: cs.getPropertyValue('--acc'), white: cs.getPropertyValue('--star-hi') || '#f4f8ff', hot: cs.getPropertyValue('--acc2'), reduced: this.reduced });
      this.sky.setState(this.state === 'boot' ? 'idle' : this.state);
    }
  },
  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(10, r.width); this.h = Math.max(10, r.height);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
  },
  setTheme() {
    const cs = getComputedStyle(document.documentElement);
    this.acc = rgb(cs.getPropertyValue('--acc'), '#3fd2ff');
    this.acc2 = rgb(cs.getPropertyValue('--acc2'), '#a8eeff');
    this.ink = rgb(cs.getPropertyValue('--ink'), '#dff7ff');
    this.dim = rgb(cs.getPropertyValue('--dim'), '#7ea3b4');
    this.bad = rgb(cs.getPropertyValue('--bad'), '#ff5a6a');
    this.holo = (document.documentElement.dataset.theme || 'holo') === 'holo';
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';
    if (this.canvas) this.useSky(LOOK() === 'meridian');
  },
  setState(s) { if (s !== this.state) { this.state = s; this.stateT = performance.now(); } this.sky?.setState(s === 'boot' ? 'idle' : s); },
  setData(d) { Object.assign(this.data, d || {}); },
  start() { if (!this.raf && this.canvas && !this.sky) this.raf = requestAnimationFrame(t => this.frame(t)); },
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; },

  arc(cx, cy, r, a0, a1, col, width, glow) {
    const { ctx } = this;
    if (glow && this.holo) { ctx.strokeStyle = rgba(col, 0.13 * glow); ctx.lineWidth = width + 7; ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke(); }
    ctx.strokeStyle = typeof col === 'string' ? col : rgba(col, 1); ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
  },

  frame(t) {
    this.raf = requestAnimationFrame(tt => this.frame(tt));
    if (PHONE && (document.hidden || t - (this.lastT || 0) < 48)) return;   // phones: 20 frames a second is plenty
    this.lastT = t;
    const { ctx, w, h, dpr } = this;
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    const st = this.state, age = (t - this.t0) / 1000;
    const R = Math.min(w, h) * 0.36, cx = w / 2, cy = h / 2;
    const draw = Math.min(1, age / 1.6), ease = 1 - Math.pow(1 - draw, 3);
    const raw = Math.max(0, Math.min(1, this.levelFn(t) || 0));
    this.lvl += (raw - this.lvl) * 0.25;
    const live = st === 'speaking' || st === 'listening';
    const col = st === 'alert' ? this.bad : st === 'offline' ? this.dim : this.acc;
    const hi = st === 'alert' ? this.bad : st === 'offline' ? this.dim : this.acc2;
    const speed = this.reduced ? 0.15 : st === 'thinking' ? 2.2 : st === 'listening' ? 1.1 : st === 'speaking' ? 0.7 : 0.3;
    this.rot += 0.0015 * speed; this.rot2 -= 0.0024 * speed; this.rot3 += 0.006 * speed;
    const pulse = st === 'listening' ? 0.5 + 0.5 * Math.sin(t / 170) : st === 'alert' ? 0.5 + 0.5 * Math.sin(t / 90) : 0;
    ctx.lineCap = 'butt';

    // light behind the instrument
    const glowA = (this.holo ? 0.16 : 0.07) + this.lvl * 0.18 + pulse * 0.06 + (st === 'thinking' ? 0.05 : 0);
    const bg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * 1.15);
    bg.addColorStop(0, rgba(col, glowA)); bg.addColorStop(0.45, rgba(col, glowA * 0.35)); bg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = bg; ctx.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4);
    ctx.globalCompositeOperation = this.holo ? 'lighter' : 'source-over';

    // gyroscope: two tilted rings turning through 3D, with a marker riding each
    for (let k = 0; k < 2; k++) {
      const spin = age * (k ? -0.23 : 0.17) * (this.reduced ? 0.2 : 1), tilt = k ? 0.9 : -0.5;
      const rx = R * (1.24 + k * 0.08), ry = rx * Math.abs(Math.cos(spin)) * 0.9 + rx * 0.06;
      ctx.strokeStyle = rgba(col, 0.16 + 0.1 * Math.abs(Math.sin(spin)));
      ctx.lineWidth = 1;
      ctx.setLineDash([R * 0.05, R * 0.03]);
      ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(0, rx * ease), Math.max(0, ry * ease), tilt, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      const m = age * (k ? 0.9 : -0.7), mx = Math.cos(m) * rx, my = Math.sin(m) * ry;
      const px = cx + mx * Math.cos(tilt) - my * Math.sin(tilt), py = cy + mx * Math.sin(tilt) + my * Math.cos(tilt);
      ctx.fillStyle = rgba(hi, 0.9); ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      if (this.holo) { ctx.fillStyle = rgba(col, 0.25); ctx.fillRect(px - 6, py - 6, 12, 12); }
    }

    // outer scale: fine ticks, every fifth longer, every fifteenth brightest
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.rot);
    ctx.strokeStyle = rgba(this.ink, 0.1); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, R * 1.02, 0, TAU * ease); ctx.stroke();
    const ticks = Math.floor(240 * ease);
    for (let i = 0; i < ticks; i++) {
      const a = (i / 240) * TAU, long = i % 20 === 0, mid = i % 5 === 0;
      const r1 = R * (long ? 0.94 : mid ? 0.965 : 0.98);
      ctx.strokeStyle = long ? rgba(hi, 0.75) : rgba(this.ink, mid ? 0.26 : 0.11);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.stroke();
    }
    ctx.restore();

    // live data arcs outside the scale: CPU over the top, GPU on the right, memory below
    const sh = this.shown, d = this.data, span = Math.PI * 0.6, rr = R * 1.1;
    ctx.font = `${Math.max(10, Math.round(R * 0.055))}px "Bahnschrift", "Atlas Sans", sans-serif`;
    if ('fontStretch' in ctx) ctx.fontStretch = 'condensed';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
    for (const [k, start, label] of PHONE ? [] : [['cpu', Math.PI * 7 / 6, 'CPU'], ['gpu', Math.PI * 11 / 6, 'GPU'], ['ram', Math.PI / 2, 'MEM']]) {   // (the PC's gauges: not on a phone)
      const v = d[k];
      sh[k] += ((v == null ? 0 : Math.max(0, Math.min(100, v)) / 100) - sh[k]) * 0.06;
      this.arc(cx, cy, rr, start, start + span * ease, rgba(this.ink, 0.08), 3);
      if (v == null || ease < 0.9) continue;
      this.arc(cx, cy, rr, start, start + span * sh[k], sh[k] > 0.9 ? this.bad : col, 3, 1);
      const mid = start + span / 2, lx = cx + Math.cos(mid) * (rr + R * 0.07), ly = cy + Math.sin(mid) * (rr + R * 0.07);
      ctx.fillStyle = rgba(this.ink, 0.6);
      ctx.textAlign = Math.abs(Math.cos(mid)) < 0.3 ? 'center' : Math.cos(mid) > 0 ? 'left' : 'right';
      ctx.textBaseline = Math.sin(mid) < -0.3 ? 'bottom' : Math.sin(mid) > 0.3 ? 'top' : 'middle';
      ctx.fillText(`${label} ${String(Math.round(v)).padStart(2, '0')}%`, lx, ly);
    }

    // a broken ring turning the other way
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.rot2);
    const dash = [0.22, 0.05, 0.6, 0.04, 0.09, 0.05, 0.35, 0.18, 0.05, 0.12];
    let a = 0, on = true, r2 = R * 0.87;
    for (const seg of dash.concat(dash)) {
      const len = seg * (TAU / 3.3);
      if (on && a / TAU < ease) this.arc(0, 0, r2, a, Math.min(a + len, TAU * ease), rgba(col, 0.55), 1.4, 0.8);
      a += len; on = !on;
      if (a > TAU) break;
    }
    ctx.restore();

    // segmented ring: the hot segments run round when it's busy
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.rot);
    const r3 = R * 0.78, segs = 24, run = Math.floor(t / (st === 'thinking' ? 60 : 160)) % segs;
    for (let i = 0; i < segs; i++) {
      if (i / segs > ease) break;
      const a0 = (i / segs) * TAU + 0.03, a1 = ((i + 1) / segs) * TAU - 0.03;
      const hot = i % 6 === 0 || ((st === 'thinking' || st === 'listening') && (i === run || i === (run + 12) % segs));
      this.arc(0, 0, r3, a0, a1, hot ? rgba(hi, 0.95) : rgba(this.ink, 0.13), hot ? 2.6 : 1.2, hot ? 1 : 0);
    }
    ctx.restore();

    // thinking: a sweep with a fading tail
    if (st === 'thinking' || st === 'boot') {
      const s0 = (t / 1000) * (st === 'boot' ? 2.4 : 3.4);
      for (let k = 0; k < 28; k++) this.arc(cx, cy, R * 0.69, s0 - k * 0.035, s0 - k * 0.035 + 0.035, rgba(hi, 0.6 * (1 - k / 28)), 2);
    }

    // radial waveform
    const r4 = R * 0.5;
    for (let i = 0; i < BARS; i++) {
      const target = live ? this.lvl * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7 + t / 140) * Math.cos(i * 0.31 - t / 260)))
        : 0.025 + 0.02 * Math.sin(i * 0.5 + t / 700);
      this.bars[i] += (target - this.bars[i]) * 0.3;
    }
    const bw = Math.max(1, (TAU * r4 / BARS) * 0.42);
    for (let i = 0; i < Math.floor(BARS * ease); i++) {
      const ang = (i / BARS) * TAU - Math.PI / 2, v = this.bars[i], len = 2 + v * R * 0.3;
      const x0 = cx + Math.cos(ang) * r4, y0 = cy + Math.sin(ang) * r4, x1 = cx + Math.cos(ang) * (r4 + len), y1 = cy + Math.sin(ang) * (r4 + len);
      if (live && this.holo) { ctx.strokeStyle = rgba(col, 0.12 + v * 0.2); ctx.lineWidth = bw + 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
      ctx.strokeStyle = live ? rgba(i % 2 ? col : hi, 0.5 + v * 0.5) : rgba(this.ink, 0.2); ctx.lineWidth = bw;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }

    // inner ring with two fast arcs, cardinal marks and a crosshair
    const r5 = R * 0.33;
    this.arc(cx, cy, r5, 0, TAU * ease, rgba(col, 0.35 + pulse * 0.5), 1, 1);
    const fa = this.rot3 * 3;
    this.arc(cx, cy, r5 * 0.86, fa, fa + 0.7, rgba(hi, 0.7), 2, 1);
    this.arc(cx, cy, r5 * 0.86, fa + Math.PI, fa + Math.PI + 0.7, rgba(hi, 0.7), 2, 1);
    ctx.strokeStyle = rgba(this.ink, 0.5); ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const q = k * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(q) * (r5 - 7), cy + Math.sin(q) * (r5 - 7)); ctx.lineTo(cx + Math.cos(q) * (r5 + 7), cy + Math.sin(q) * (r5 + 7)); ctx.stroke();
    }
    const g = R * 0.05, c = R * 0.14;
    ctx.strokeStyle = rgba(this.ink, 0.3);
    ctx.beginPath();
    ctx.moveTo(cx - c, cy); ctx.lineTo(cx - g, cy); ctx.moveTo(cx + g, cy); ctx.lineTo(cx + c, cy);
    ctx.moveTo(cx, cy - c); ctx.lineTo(cx, cy - g); ctx.moveTo(cx, cy + g); ctx.lineTo(cx, cy + c);
    ctx.stroke();
    const dot = 2.4 + this.lvl * 5 + pulse * 2;
    if (this.holo) { ctx.fillStyle = rgba(col, 0.25); ctx.fillRect(cx - dot * 1.5, cy - dot * 1.5, dot * 3, dot * 3); }
    ctx.fillStyle = rgba(hi, 0.95);
    ctx.fillRect(cx - dot / 2, cy - dot / 2, dot, dot);

    // a download or progress readout
    if (this.progress != null) this.arc(cx, cy, R * 0.93, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, Math.min(1, this.progress)), hi, 2, 1);
    ctx.globalCompositeOperation = 'source-over';
  },
};

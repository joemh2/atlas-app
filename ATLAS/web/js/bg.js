// The room behind the panels: big instrument rings turning at the screen edges, a slow scanning arc, sliding edge
// scales, drifting motes and two columns of live readout. Faint, so the panels stay readable; 30 fps; stops when hidden.
const TAU = Math.PI * 2;

export const bg = {
  cv: null, ctx: null, w: 0, h: 0, raf: 0, last: 0, motes: [], cols: [], acc: '63,210,255', on: true,

  init(canvas) {
    if (this.cv) return;
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.fit = () => {
      if (this.mode === 'sky') { clearTimeout(this.fitT); this.fitT = setTimeout(() => this.drawSky(), 120); return; }
      this.w = canvas.width = innerWidth; this.h = canvas.height = innerHeight;
    };
    addEventListener('resize', this.fit);
    for (let i = 0; i < 70; i++) this.motes.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, s: Math.random() * TAU });
    for (let i = 0; i < 2; i++) this.cols.push(Array.from({ length: 40 }, () => this.word()));
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()));
    this.setTheme(); this.start();
  },

  // 4.6: a still night sky behind everything (drawn once, no animation): faint stars, and the graticule of a polar
  // star chart, its pole above the top of the screen
  drawSky() {
    const cv = this.cv, ctx = this.ctx;
    if (!cv) return;
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    this.w = w; this.h = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const root = document.documentElement, cs = getComputedStyle(root);
    const star = (cs.getPropertyValue('--star').trim() || '234, 241, 255'), acc = this.acc;
    const red = root.dataset.theme === 'red', small = w < 720;
    let seed = 20261222;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // graticule
    const px = w / 2, py = -h * (small ? 0.55 : 0.85);
    const fade = ctx.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, `rgba(${star},${red || small ? 0.035 : 0.05})`); fade.addColorStop(0.75, `rgba(${star},0.015)`); fade.addColorStop(1, `rgba(${star},0)`);
    ctx.strokeStyle = fade; ctx.lineWidth = 1;
    for (let i = -7; i <= 7; i++) {
      const a = Math.PI / 2 + i * (small ? 0.16 : 0.105);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * h * 5, py + Math.sin(a) * h * 5); ctx.stroke();
    }
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(px, py, h * (small ? 0.7 : 1.05) + k * h * 0.38, 0, Math.PI); ctx.stroke(); }
    // stars: mostly faint, a few bright ones with a soft glow
    const n = Math.min(red ? 260 : 640, Math.round(w * h / (red ? 2600 : 2100)));
    for (let i = 0; i < n; i++) {
      const x = R() * w, y = R() * h, mag = Math.pow(R(), 5), tint = R() < 0.12 ? acc : star;
      const a = (0.08 + mag * 0.62) * (red ? 0.7 : 1) * (0.5 + 0.5 * (1 - y / h));
      if (mag > 0.9) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, 5);
        g.addColorStop(0, `rgba(${tint},${a * 0.35})`); g.addColorStop(1, `rgba(${tint},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - 5, y - 5, 10, 10);
      }
      ctx.fillStyle = `rgba(${tint},${a})`;
      ctx.beginPath(); ctx.arc(x, y, 0.4 + mag * 0.9, 0, TAU); ctx.fill();
    }
  },
  word() { return Math.random() < 0.5 ? (Math.random() * 0xffff | 0).toString(16).toUpperCase().padStart(4, '0') : (Math.random() * 100).toFixed(2); },
  setTheme() {
    const a = getComputedStyle(document.documentElement).getPropertyValue('--a').trim();
    if (a) this.acc = a;
    this.on = document.documentElement.dataset.motion !== 'reduced';
    if (!this.cv) return;
    this.mode = (document.documentElement.dataset.look || 'meridian') === 'meridian' ? 'sky' : 'rings';
    if (this.mode === 'sky') { this.stop(); this.drawSky(); }
    else if (innerWidth > 720) { this.fit(); this.start(); }
    else { this.stop(); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); }   // (the classic rings are too heavy for a phone)
  },
  start() { if (!this.raf && this.cv && this.mode !== 'sky') this.raf = requestAnimationFrame(t => this.frame(t)); },
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; },

  ring(cx, cy, r, t, speed, alpha, kind) {
    const { ctx } = this, c = this.acc;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * speed);
    ctx.strokeStyle = `rgba(${c},${alpha})`; ctx.lineWidth = 1;
    if (kind === 'ticks') {
      for (let i = 0; i < 180; i++) {
        const a = i / 180 * TAU, l = i % 15 === 0 ? 14 : i % 5 === 0 ? 8 : 4;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * (r - l), Math.sin(a) * (r - l)); ctx.stroke();
      }
    } else if (kind === 'arcs') {
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; ctx.beginPath(); ctx.arc(0, 0, r, a, a + 0.55); ctx.stroke(); }
    } else {
      ctx.setLineDash([2, 7]); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  },

  frame(t) {
    this.raf = requestAnimationFrame(tt => this.frame(tt));
    if (t - this.last < 33) return;
    this.last = t;
    const { ctx, w, h } = this, c = this.acc, s = t / 1000;
    ctx.clearRect(0, 0, w, h);
    if (!this.on) return;
    // two instrument clusters half off-screen, turning against each other
    const R = Math.max(w, h) * 0.32;
    for (const [cx, cy, dir] of [[-R * 0.35, h * 0.62, 1], [w + R * 0.35, h * 0.3, -1]]) {
      this.ring(cx, cy, R, s, 0.02 * dir, 0.07, 'ticks');
      this.ring(cx, cy, R * 0.86, s, -0.05 * dir, 0.09, 'arcs');
      this.ring(cx, cy, R * 0.72, s, 0.03 * dir, 0.08, 'dots');
      this.ring(cx, cy, R * 1.12, s, -0.012 * dir, 0.05, 'dots');
      // a scanning beam sweeping across the cluster
      const a = s * 0.35 * dir;
      const g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.1);
      g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(1, `rgba(${c},0.06)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R * 1.1, a, a + 0.3); ctx.closePath(); ctx.fill();
    }
    // sliding scales along the top and bottom edges
    ctx.strokeStyle = `rgba(${c},0.18)`; ctx.lineWidth = 1;
    const off = (s * 18) % 40;
    ctx.beginPath();
    for (let x = -off; x < w; x += 10) {
      const big = Math.round((x + off) / 10) % 4 === 0;
      ctx.moveTo(x, h - 2); ctx.lineTo(x, h - (big ? 9 : 5));
      ctx.moveTo(w - x, 2); ctx.lineTo(w - x, big ? 9 : 5);
    }
    ctx.stroke();
    // drifting motes
    for (const m of this.motes) {
      m.y -= 0.00025 * m.z; m.x += Math.sin(s * 0.3 + m.s) * 0.00008;
      if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
      const a = 0.12 + 0.25 * m.z * (0.5 + 0.5 * Math.sin(s * 2 + m.s));
      ctx.fillStyle = `rgba(${c},${a})`;
      ctx.fillRect(m.x * w, m.y * h, 1.6 * m.z, 1.6 * m.z);
    }
    // two columns of live readout at the far edges
    ctx.font = '10px "Cascadia Mono", Consolas, "Atlas Code", monospace';
    const step = 14, scroll = (s * 22) % step;
    this.cols.forEach((col, i) => {
      if (Math.random() < 0.08) { col.pop(); col.unshift(this.word()); }
      const x = i ? w - 40 : 8;
      col.forEach((wd, j) => {
        const y = j * step - scroll + 60;
        if (y < 50 || y > h - 30) return;
        ctx.fillStyle = `rgba(${c},${0.05 + 0.1 * (1 - j / col.length)})`;
        ctx.fillText(wd, x, y);
      });
    });
  },
};

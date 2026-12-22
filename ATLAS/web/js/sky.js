// The celestial sphere: ATLAS's core in the 4.6 look. Atlas carries the sky, so the core is a globe of stars with an
// armillary of dotted rings and faint constellation lines. It turns slowly while it waits, ripples towards you while
// it listens, its bands turn and its constellations fire while it thinks, and it swells with the voice while it speaks.
// WebGL (one draw call for the stars and rings, one for the lines); a plain 2D canvas if WebGL isn't there.

const TAU = Math.PI * 2;
const PHONE = matchMedia('(max-width: 720px)').matches || /iPhone|iPad|Android/.test(navigator.userAgent);

function rgb(v, fb) {
  let h = String(v || '').trim() || fb;
  if (h.startsWith('rgb')) return h.match(/[\d.]+/g).slice(0, 3).map(Number);
  if (/^\d/.test(h)) return h.split(',').slice(0, 3).map(Number);   // "236, 242, 255"
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const unit = c => c.map(x => x / 255);

// a small, repeatable random so the same sky comes back every time
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

// how each state moves; the sky eases between them
const STATES = {
  boot: { spin: 0.10, listen: 0, think: 0.3, speak: 0, alert: 0, off: 0 },
  idle: { spin: 0.055, listen: 0, think: 0, speak: 0, alert: 0, off: 0 },
  listening: { spin: 0.03, listen: 1, think: 0, speak: 0, alert: 0, off: 0 },
  thinking: { spin: 0.32, listen: 0, think: 1, speak: 0, alert: 0, off: 0 },
  speaking: { spin: 0.07, listen: 0, think: 0, speak: 1, alert: 0, off: 0 },
  alert: { spin: 0.12, listen: 0, think: 0, speak: 0, alert: 1, off: 0 },
  offline: { spin: 0.02, listen: 0, think: 0, speak: 0, alert: 0, off: 1 },
};

const SHARED = `
attribute vec3 a_pos;
attribute vec4 a_info;      // x: brightness 0-1, y: seed 0-1, z: kind (0 star, 1 sphere ring, 2 orbit ring, 3 line), w: line order
uniform mat3 u_rot, u_orb;
uniform vec2 u_res;
uniform float u_R, u_dpr, u_t, u_listen, u_think, u_speak, u_level, u_build, u_alert, u_off, u_calm;
varying float v_a, v_kind, v_spike, v_heat;

vec3 hash3(float s) {
  return fract(sin(vec3(s * 127.1, s * 311.7, s * 74.7)) * 43758.5453) * 2.0 - 1.0;
}

void place(out vec4 clip, out float alpha, out float depth) {
  float kind = a_info.z, seed = a_info.y, mag = a_info.x;
  float orbit = (kind > 1.5 && kind < 2.5) ? 1.0 : 0.0;   // the orbit ring keeps its own angle; everything else turns with the stars
  vec3 p = a_pos;
  // thinking: the sky's bands turn at different speeds, like a planet's clouds
  if (orbit < 0.5) {
    float lat = p.y;
    float tw = u_think * (sin(lat * 4.0 + u_t * 0.9) * 0.55 + sin(lat * 9.0 - u_t * 1.7) * 0.18);
    float c = cos(tw), s = sin(tw);
    p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
  }
  vec3 v = orbit > 0.5 ? u_orb * p : u_rot * p;
  float r = 1.0;
  // speaking: the surface swells and ripples with the voice
  float wave = 0.5 + 0.25 * sin(p.y * 7.0 - u_t * 5.0) + 0.25 * sin(atan(p.z, p.x) * 4.0 + u_t * 2.3);
  r += u_speak * u_level * (0.05 + 0.13 * wave) * (orbit > 0.5 ? 0.4 : 1.0);
  // listening: rings of light run out from the point facing you
  float facing = clamp(v.z / max(length(v), 0.001), -1.0, 1.0);
  float ang = acos(facing);
  float ripple = max(0.0, sin(ang * 7.0 - u_t * 5.5));
  r += u_listen * (0.015 + u_level * 0.11) * ripple * smoothstep(-0.3, 0.9, facing) * (orbit > 0.5 ? 0.3 : 1.0);
  // thinking: the whole thing draws in a little, concentrating
  r *= 1.0 - u_think * 0.035;
  v *= r;
  // start-up: every star flies in from far away
  float k = clamp(u_build * 1.7 - seed * 0.7, 0.0, 1.0);
  k = 1.0 - pow(1.0 - k, 3.0);
  vec3 far = normalize(hash3(seed * 91.7 + mag)) * (2.6 + seed * 2.4) + vec3(0.0, 0.0, 1.2 * (1.0 - seed));
  v = mix(far, v, k);
  // perspective
  float D = 3.4;
  float persp = D / (D - v.z);
  vec2 s2 = v.xy * persp * u_R;
  clip = vec4(s2.x / (u_res.x * 0.5), s2.y / (u_res.y * 0.5), 0.0, 1.0);
  depth = v.z;
  // light: the far side is dimmer, the rim a little brighter, like an atmosphere
  float back = smoothstep(-1.1, 0.7, v.z);
  float rim = 1.0 - abs(facing);
  float twinkle = 1.0 - 0.18 * (1.0 - u_calm) * (0.5 + 0.5 * sin(u_t * (1.3 + seed * 3.1) + seed * 40.0));
  alpha = (0.18 + 0.82 * back) * (1.0 + rim * 0.45) * twinkle * (0.25 + 0.75 * k) * k;
  alpha *= 1.0 + u_level * (u_speak * 0.9 + u_listen * 0.6 * ripple);
  alpha *= 1.0 - u_off * 0.55;
  alpha *= 1.0 + u_alert * (0.4 + 0.4 * sin(u_t * 9.0));
}
`;

const VS = `
precision highp float;
${SHARED}
void main() {
  vec4 clip; float alpha, depth;
  place(clip, alpha, depth);
  float kind = a_info.z, mag = a_info.x;
  float scale = clamp(u_R / (190.0 * u_dpr), 0.7, 1.45) * u_dpr;
  float size;
  v_spike = 0.0;
  if (kind < 0.5) {
    size = (1.25 + 3.1 * mag * mag) * scale;
    if (mag > 0.965) { v_spike = 1.0; size *= 4.2; }
  } else {
    size = (kind < 1.5 ? 1.5 : 1.3) * scale * (mag > 0.5 ? 1.9 : 1.0);
    alpha *= (kind < 1.5 ? 0.75 : 0.55) * (mag > 0.5 ? 1.5 : 1.0) * (1.0 + u_think * 0.8);
  }
  float persp = 3.4 / (3.4 - depth);
  gl_PointSize = max(1.0, size * mix(0.75, 1.15, clamp(persp - 0.6, 0.0, 1.0)));
  gl_Position = clip;
  v_a = alpha * (kind < 0.5 ? (0.55 + 0.6 * mag) : 1.0);
  v_kind = kind;
  v_heat = clamp(u_level * (u_speak + u_listen * 0.5) + u_think * 0.25, 0.0, 1.0);
}`;

const VS_LINES = `
precision highp float;
${SHARED}
void main() {
  vec4 clip; float alpha, depth;
  place(clip, alpha, depth);
  float order = a_info.w;
  // thinking: the constellations fire one after another; speaking: they light with the voice
  float run = fract(u_t * 0.42 - order);
  float fire = exp(-run * run * 40.0);
  gl_Position = clip;
  gl_PointSize = 1.0;
  v_a = alpha * (0.11 + u_think * 0.85 * fire + u_speak * u_level * 0.35 + u_listen * 0.05) * (1.0 - u_off * 0.6);
  v_kind = 3.0; v_spike = 0.0;
  v_heat = u_think * fire;
}`;

const FS = `
precision mediump float;
varying float v_a, v_kind, v_spike, v_heat;
uniform vec3 u_col, u_white, u_hot;
void main() {
  if (v_kind > 2.5) {
    vec3 c = mix(u_col, u_white, 0.35 + v_heat * 0.5);
    gl_FragColor = vec4(c * v_a, v_a);
    return;
  }
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  float a;
  if (v_spike > 0.5) {
    float core = exp(-d * d * 60.0);
    float glow = exp(-d * d * 9.0) * 0.35;
    float sx = exp(-abs(q.y) * 90.0) * (1.0 - smoothstep(0.0, 0.5, abs(q.x)));
    float sy = exp(-abs(q.x) * 90.0) * (1.0 - smoothstep(0.0, 0.5, abs(q.y)));
    a = core * 1.4 + glow + (sx + sy) * 0.5;
  } else {
    float core = exp(-d * d * 7.0);
    a = core + exp(-d * d * 2.2) * 0.25;
  }
  a *= 1.0 - smoothstep(0.82, 1.0, d);
  float white = clamp(a * 0.9 - 0.15, 0.0, 1.0);
  vec3 c = mix(mix(u_col, u_hot, v_heat * 0.6), u_white, white);
  float o = clamp(a * v_a, 0.0, 1.0);
  gl_FragColor = vec4(c * o, o);
}`;

export class Sky {
  constructor(canvas, { stars, levelFn, state = 'idle', build = 1 } = {}) {
    this.cv = canvas;
    this.levelFn = levelFn || (() => 0);
    this.state = state;
    this.p = { ...STATES[state] };
    this.build = build;               // 1 = whole; 0 = scattered (start-up)
    this.buildTo = 1;
    this.lvl = 0; this.spin = 0.6; this.orb = 0; this.t = 0; this.last = 0; this.raf = 0;
    this.stars = stars || (PHONE ? 1500 : 3200);
    this.scale = 0.355;   // the globe's radius, as a share of the canvas
    this.reduced = false;
    this.progress = null;
    this.colors = { col: [0.55, 0.77, 1], white: [0.96, 0.97, 1], hot: [0.84, 0.91, 1] };
    this.idleSince = performance.now();
    this.gl = null;
    try {
      this.gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    } catch { this.gl = null; }
    this.mesh();
    if (this.gl && !this.setupGL()) this.gl = null;
    if (!this.gl) this.ctx = canvas.getContext('2d');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.stop(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.setupGL(); this.start(); });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.onVis = () => (document.hidden ? this.stop() : this.start());
    document.addEventListener('visibilitychange', this.onVis);
    this.resize();
  }

  // ------------------------------------------------ the sky itself
  mesh() {
    const R = rng(1977), pos = [], info = [];
    const N = this.stars, golden = Math.PI * (3 - Math.sqrt(5));
    const bright = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), th = i * golden;
      let x = Math.cos(th) * r, z = Math.sin(th) * r, yy = y;
      x += (R() - 0.5) * 0.03; yy += (R() - 0.5) * 0.03; z += (R() - 0.5) * 0.03;
      const l = Math.hypot(x, yy, z) || 1;
      x /= l; yy /= l; z /= l;
      const mag = Math.pow(R(), 3.2);
      pos.push(x, yy, z); info.push(mag, R(), 0, 0);
      if (mag > 0.55) bright.push([x, yy, z, mag]);
    }
    // the armillary: an equator and an ecliptic that turn with the stars, every 15° a brighter hour mark
    const ring = (n, rad, tilt, kind) => {
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
        const y = -Math.sin(tilt) * z, zz = Math.cos(tilt) * z;
        pos.push(x, y, zz); info.push(i % (n / 24) === 0 ? 1 : 0.2, R(), kind, 0);
      }
    };
    ring(240, 1.035, 0, 1);
    ring(240, 1.075, 23.44 * Math.PI / 180, 1);
    ring(288, 1.36, 0, 2);   // the orbit ring, held at its own angle
    this.nPoints = pos.length / 3;
    // constellations: join bright stars to their nearest bright neighbours
    const lines = [], linfo = [];
    const used = new Set();
    bright.sort((a, b) => b[3] - a[3]);
    const pick = bright.slice(0, PHONE ? 70 : 110);
    for (let i = 0; i < pick.length; i++) {
      const a = pick[i];
      const near = pick.map((b, j) => [j, Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))])
        .filter(([j, d]) => j !== i && d < 0.42).sort((x, y) => x[1] - y[1]).slice(0, i % 3 === 0 ? 2 : 1);
      for (const [j] of near) {
        const key = i < j ? i + '-' + j : j + '-' + i;
        if (used.has(key)) continue;
        used.add(key);
        const order = R(), b = pick[j];
        lines.push(a[0], a[1], a[2], b[0], b[1], b[2]);
        linfo.push(a[3], R(), 3, order, b[3], R(), 3, order);
      }
    }
    this.nLines = lines.length / 3;
    this.data = { pos: new Float32Array(pos), info: new Float32Array(info), lpos: new Float32Array(lines), linfo: new Float32Array(linfo) };
  }

  setupGL() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('sky shader', gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const prog = (vs, fs) => {
      const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
      if (!v || !f) return null;
      const p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f);
      gl.bindAttribLocation(p, 0, 'a_pos'); gl.bindAttribLocation(p, 1, 'a_info');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('sky link', gl.getProgramInfoLog(p)); return null; }
      const u = {};
      for (const n of ['u_rot', 'u_orb', 'u_res', 'u_R', 'u_dpr', 'u_t', 'u_listen', 'u_think', 'u_speak', 'u_level', 'u_build', 'u_alert', 'u_off', 'u_calm', 'u_col', 'u_white', 'u_hot']) u[n] = gl.getUniformLocation(p, n);
      return { p, u };
    };
    this.pp = prog(VS, FS); this.pl = prog(VS_LINES, FS);
    if (!this.pp || !this.pl) return false;
    const buf = arr => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); return b; };
    const d = this.data;
    this.b = { pos: buf(d.pos), info: buf(d.info), lpos: buf(d.lpos), linfo: buf(d.linfo) };
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    return true;
  }

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.dpr = Math.min(PHONE ? 2.5 : 2, window.devicePixelRatio || 1);
    this.w = Math.round(r.width * this.dpr); this.h = Math.round(r.height * this.dpr);
    if (this.w > 0 && this.h > 0 && (this.cv.width !== this.w || this.cv.height !== this.h)) { this.cv.width = this.w; this.cv.height = this.h; }
    if (this.w > 0) this.start();
  }

  setColors({ col, white, hot, reduced } = {}) {
    if (col) this.colors.col = unit(rgb(col, '#8ec5ff'));
    if (white) this.colors.white = unit(rgb(white, '#f4f8ff'));
    if (hot) this.colors.hot = unit(rgb(hot, '#d6e8ff'));
    if (reduced != null) this.reduced = reduced;
  }

  setState(s) {
    if (!STATES[s] || s === this.state) return;
    this.state = s;
    if (s !== 'idle') this.idleSince = performance.now();
    else this.idleSince = performance.now();
    this.start();
  }
  assemble(from = 0) { this.build = from; this.buildTo = 1; this.start(); }

  start() { if (!this.raf && !this.lost && !document.hidden) { this.last = 0; this.raf = requestAnimationFrame(t => this.frame(t)); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() {
    this.stop(); this.ro?.disconnect(); document.removeEventListener('visibilitychange', this.onVis);
    try { this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { }
  }

  // ------------------------------------------------ each frame
  frame(t) {
    this.raf = requestAnimationFrame(tt => this.frame(tt));
    if (!this.w || !this.h) return;
    // the rate it needs: phones 30 a second, a computer 60, both slower while nothing is happening
    const quiet = this.state === 'idle' && performance.now() - this.idleSince > 8000 && this.build >= 1;
    const gap = PHONE ? (quiet ? 50 : 33) : (quiet ? 33 : 15);
    if (this.last && t - this.last < gap) return;
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0.016;
    this.last = t;
    this.t += dt;
    const target = STATES[this.state] || STATES.idle;
    const ease = 1 - Math.exp(-dt * 3.2);
    for (const k in target) this.p[k] += (target[k] - this.p[k]) * ease;
    if (this.build < this.buildTo) this.build = Math.min(this.buildTo, this.build + dt / 2.4);
    let raw = 0;
    try { raw = Math.max(0, Math.min(1, this.levelFn(t) || 0)); } catch { }
    this.lvl += (raw - this.lvl) * (raw > this.lvl ? 0.45 : 0.12);
    const slow = this.reduced ? 0.25 : 1;
    this.spin += this.p.spin * dt * slow;
    this.orb += (0.05 + this.p.think * 0.5) * dt * slow;
    this.onFrame?.(this);
    if (this.gl) this.drawGL(); else this.draw2D();
  }

  matrices() {
    // the sky turns about its pole; the pole leans back and to one side so you see it as a globe
    const a = this.spin, tx = -0.42, tz = 0.18;
    const ca = Math.cos(a), sa = Math.sin(a), cx = Math.cos(tx), sx = Math.sin(tx), cz = Math.cos(tz), sz = Math.sin(tz);
    // M = Rz(tz) * Rx(tx) * Ry(a)
    const Ry = [ca, 0, -sa, 0, 1, 0, sa, 0, ca];
    const mul = (A, B) => {   // column-major 3x3
      const o = new Array(9);
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = A[r] * B[c * 3] + A[3 + r] * B[c * 3 + 1] + A[6 + r] * B[c * 3 + 2];
      return o;
    };
    const Rx = [1, 0, 0, 0, cx, sx, 0, -sx, cx];
    const Rz = [cz, sz, 0, -sz, cz, 0, 0, 0, 1];
    const rot = mul(Rz, mul(Rx, Ry));
    const b = this.orb, cb = Math.cos(b), sb = Math.sin(b), ox = -0.3, cox = Math.cos(ox), sox = Math.sin(ox), oz = -0.12, coz = Math.cos(oz), soz = Math.sin(oz);
    const orb = mul([coz, soz, 0, -soz, coz, 0, 0, 0, 1], mul([1, 0, 0, 0, cox, sox, 0, -sox, cox], [cb, 0, -sb, 0, 1, 0, sb, 0, cb]));
    return { rot: new Float32Array(rot), orb: new Float32Array(orb) };
  }

  uniforms(P) {
    const gl = this.gl, u = P.u, p = this.p, { rot, orb } = this.matrices();
    gl.uniformMatrix3fv(u.u_rot, false, rot); gl.uniformMatrix3fv(u.u_orb, false, orb);
    gl.uniform2f(u.u_res, this.w, this.h);
    gl.uniform1f(u.u_R, Math.min(this.w, this.h) * this.scale);
    gl.uniform1f(u.u_dpr, this.dpr);
    gl.uniform1f(u.u_t, this.reduced ? this.t * 0.25 : this.t);
    gl.uniform1f(u.u_listen, p.listen); gl.uniform1f(u.u_think, p.think); gl.uniform1f(u.u_speak, p.speak);
    gl.uniform1f(u.u_level, this.lvl); gl.uniform1f(u.u_build, this.build);
    gl.uniform1f(u.u_alert, p.alert); gl.uniform1f(u.u_off, p.off); gl.uniform1f(u.u_calm, this.reduced ? 1 : 0);
    const c = this.colors, off = p.off;
    const grey = v => v.map(x => x * (1 - off * 0.7) + 0.55 * off * 0.7);
    gl.uniform3fv(u.u_col, grey(c.col)); gl.uniform3fv(u.u_white, grey(c.white)); gl.uniform3fv(u.u_hot, grey(c.hot));
  }

  drawGL() {
    const gl = this.gl;
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    // lines
    gl.useProgram(this.pl.p); this.uniforms(this.pl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.lpos); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.linfo); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.LINES, 0, this.nLines);
    // stars and rings
    gl.useProgram(this.pp.p); this.uniforms(this.pp);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.pos); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.info); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, this.nPoints);
  }

  // without WebGL: the same sky, fewer stars, drawn with the 2D canvas
  draw2D() {
    const ctx = this.ctx, { w, h } = this, d = this.data, p = this.p;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const { rot, orb } = this.matrices(), R = Math.min(w, h) * this.scale, cx = w / 2, cy = h / 2;
    const c = this.colors.col.map(x => Math.round(x * 255)), wh = this.colors.white.map(x => Math.round(x * 255));
    const step = this.gl ? 1 : 2, k = 1 - Math.pow(1 - Math.min(1, this.build), 3);
    for (let i = 0; i < this.nPoints; i += (d.info[i * 4 + 2] > 0.5 ? 2 : step)) {
      const kind = d.info[i * 4 + 2], mag = d.info[i * 4], M = kind > 1.5 ? orb : rot;
      const x0 = d.pos[i * 3], y0 = d.pos[i * 3 + 1], z0 = d.pos[i * 3 + 2];
      let x = M[0] * x0 + M[3] * y0 + M[6] * z0, y = M[1] * x0 + M[4] * y0 + M[7] * z0, z = M[2] * x0 + M[5] * y0 + M[8] * z0;
      const sw = 1 + p.speak * this.lvl * 0.12;
      x *= sw; y *= sw; z *= sw;
      const pr = 3.4 / (3.4 - z), a = (0.18 + 0.82 * Math.max(0, Math.min(1, (z + 1.1) / 1.8))) * (kind ? 0.5 : 0.35 + 0.65 * mag) * k * (1 - p.off * 0.5);
      const s = (kind ? 1.1 : 0.8 + 2.4 * mag * mag) * this.dpr;
      const col = mag > 0.8 ? wh : c;
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${Math.min(1, a)})`;
      ctx.fillRect(cx + x * pr * R - s / 2, cy - y * pr * R - s / 2, s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

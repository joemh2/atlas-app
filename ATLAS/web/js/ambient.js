// Ambient sounds, made right here in the browser (nothing to download): rain, fire, ocean, brown noise, white noise
// and a deep space hum, with an optional sleep timer that fades them out. "Atlas, play rain sounds for 30 minutes."

let ctx = null, master = null, parts = [], timers = [], stopAt = 0;

function noiseBuffer(kind, secs = 4) {
  const n = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    else d[i] = w;
  }
  return buf;
}

function loop(kind, gain, filters = []) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(kind); src.loop = true;
  let node = src;
  for (const [type, freq, q] of filters) {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    node.connect(f); node = f;
  }
  const g = ctx.createGain(); g.gain.value = gain;
  node.connect(g); g.connect(master); src.start();
  parts.push(src);
  return g;
}

// little random sounds on top: raindrops, fire crackles
function sprinkle(perSec, make) {
  const tick = () => {
    if (!ctx) return;
    const n = Math.random() < perSec / 10 ? 1 + (Math.random() < 0.2) : 0;
    for (let i = 0; i < n; i++) make();
  };
  timers.push(setInterval(tick, 100));
}

function click(freq, len, vol, type = 'bandpass') {
  const n = Math.floor(ctx.sampleRate * len), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n / 5));
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master);
  s.start(ctx.currentTime + Math.random() * 0.09);
}

const SOUNDS = {
  rain() {
    loop('pink', 0.55, [['highpass', 400], ['lowpass', 5200]]);
    loop('brown', 0.25, [['lowpass', 500]]);
    sprinkle(14, () => click(2200 + Math.random() * 3500, 0.02, 0.05 + Math.random() * 0.08));
  },
  fire() {
    loop('brown', 0.7, [['lowpass', 700]]);
    sprinkle(4, () => click(1800 + Math.random() * 2500, 0.012 + Math.random() * 0.02, 0.15 + Math.random() * 0.35, 'highpass'));
  },
  ocean() {
    const g = loop('pink', 0.0, [['lowpass', 1400]]);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 0.085; depth.gain.value = 0.32;
    lfo.connect(depth); depth.connect(g.gain); g.gain.value = 0.38; lfo.start(); parts.push(lfo);
    loop('brown', 0.3, [['lowpass', 300]]);
  },
  brown() { loop('brown', 0.8, [['lowpass', 900]]); },
  white() { loop('white', 0.12, [['lowpass', 9000]]); },
  space() {
    for (const [f, v] of [[55, 0.18], [82.6, 0.1], [110.3, 0.05]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(master); o.start(); parts.push(o);
    }
    loop('brown', 0.25, [['bandpass', 240, 0.7]]);
  },
};
const ALIASES = { thunder: 'rain', storm: 'rain', rainfall: 'rain', fireplace: 'fire', campfire: 'fire', waves: 'ocean', sea: 'ocean',
  beach: 'ocean', noise: 'brown', 'brown noise': 'brown', 'white noise': 'white', hum: 'space', drone: 'space' };

export const ambient = {
  playing: '',
  names: Object.keys(SOUNDS),
  set(kind, minutes) {
    kind = String(kind || '').toLowerCase().trim();
    if (!kind || kind === 'stop' || kind === 'off') return this.stop();
    kind = SOUNDS[kind] ? kind : ALIASES[kind] || Object.keys(SOUNDS).find(k => kind.includes(k)) || 'rain';
    this.stop(true);
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume?.();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    master.gain.linearRampToValueAtTime(0.6, ctx.currentTime + 3);   // fade in
    SOUNDS[kind]();
    this.playing = kind;
    const mins = Number(minutes) || 0;
    if (mins > 0) { stopAt = Date.now() + mins * 60e3; timers.push(setTimeout(() => this.stop(), mins * 60e3)); }
  },
  stop(now = false) {
    timers.forEach(t => { clearInterval(t); clearTimeout(t); }); timers = [];
    const old = parts, m = master;
    parts = []; master = null; this.playing = ''; stopAt = 0;
    if (!m || !ctx) return;
    const fade = now ? 0.3 : 8;   // the sleep timer fades out gently
    m.gain.cancelScheduledValues(ctx.currentTime);
    m.gain.setValueAtTime(m.gain.value, ctx.currentTime);
    m.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    setTimeout(() => { old.forEach(p => { try { p.stop(); } catch { } }); try { m.disconnect(); } catch { } }, fade * 1000 + 200);
  },
  // quieter while ATLAS talks
  duck(on) { if (master && ctx) master.gain.setTargetAtTime(on ? 0.18 : 0.6, ctx.currentTime, 0.3); },
  left() { return stopAt ? Math.max(0, Math.round((stopAt - Date.now()) / 60e3)) : null; },
};

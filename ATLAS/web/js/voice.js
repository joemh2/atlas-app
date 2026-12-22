// Voice in and out. Neural voice from the computer when available, otherwise the device's own voice.
import { api, isHost } from './api.js';
import { native } from './native.js';
import { store } from './store.js';
import { speakable, splitSentences, sleep, matchWakeText, wakePhrases } from './util.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|pipe organ|fred|junior|ralph|kathy|grandma|grandpa|rocko|shelley|sandy|flo|reed|eddy/i;
const MALE = /daniel|arthur|oliver|george|ryan|thomas|elliot|alfie|harry|malcolm|\bmale\b|rjs|gbd|jamie|noah|guy|ethan|james|lewis/i;

export const voice = {
  ctx: null, analyser: null, buf: null, micAnalyser: null, micBuf: null,
  level: 0, speaking: false, listening: false, rec: null,
  micStream: null, bargeIv: 0, recKind: '', _partial: null,
  canSpeak: 'speechSynthesis' in window,
  queue: [], running: false, gen: 0, part: 0, making: 0, screen: Math.random().toString(36).slice(2, 10), current: null, idleWaiters: [],
  bumps: 0, listeners: new Set(), lastSystem: null,

  get browserSR() { return !!SR && window.isSecureContext; },
  get canWhisper() { return !!(navigator.mediaDevices?.getUserMedia && window.isSecureContext && window.MediaRecorder && api.earsReady); },
  get canListen() { return native.ok || this.browserSR || this.canWhisper; },
  sttEngine() {
    if (native.ok) return 'native';
    const pref = store.dev.stt || 'auto';
    if (pref === 'browser' && this.browserSR) return 'browser';
    if (pref === 'whisper' && this.canWhisper) return 'whisper';
    if (this.canWhisper && (isHost || !this.browserSR)) return 'whisper';
    return this.browserSR ? 'browser' : this.canWhisper ? 'whisper' : null;
  },
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { this.listeners.forEach(fn => { try { fn(this); } catch (e) { console.error(e); } }); },
  setSpeaking(v) { if (this.speaking !== v) { this.speaking = v; this.emit(); } },
  setListening(v) { if (this.listening !== v) { this.listening = v; this.emit(); } },

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.connect(this.ctx.destination);
        this.buf = new Uint8Array(this.analyser.fftSize);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource();
      s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    } catch { }
    if (this.canSpeak && !this._primed) { this._primed = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { } }
  },

  // ------------------------------------------------ sound effects
  sfx(name) {
    if (!store.dev.sounds || !this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const tone = (f, start, dur, type = 'sine', gain = 0.07, f2) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t + start);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + start + dur);
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(gain, t + start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t + start); o.stop(t + start + dur + 0.05);
    };
    if (name === 'wake') { tone(587, 0, 0.12); tone(880, 0.08, 0.2); }
    else if (name === 'listen') tone(1046, 0, 0.09, 'sine', 0.045);
    else if (name === 'hear') { tone(988, 0, 0.06, 'sine', 0.035); tone(1319, 0.05, 0.08, 'sine', 0.03); }
    else if (name === 'done') { tone(880, 0, 0.07, 'sine', 0.04); tone(659, 0.06, 0.11, 'sine', 0.04); }
    else if (name === 'error') { tone(330, 0, 0.12, 'triangle', 0.06); tone(220, 0.1, 0.22, 'triangle', 0.06); }
    else if (name === 'boot') { tone(110, 0, 0.9, 'sine', 0.05, 440); tone(220, 0.3, 0.9, 'sine', 0.035, 880); tone(1318, 0.95, 0.35, 'sine', 0.03); }
    else if (name === 'alarm') [0, 0.16, 0.32, 0.64, 0.8, 0.96].forEach((s, i) => tone([784, 988, 1175][i % 3], s, 0.15, 'triangle', 0.11));
    else if (name === 'tick') tone(1600, 0, 0.025, 'square', 0.015);
    else if (name === 'shutter') { tone(1800, 0, 0.04, 'square', 0.03); tone(900, 0.04, 0.06, 'square', 0.025); }
  },

  // ------------------------------------------------ speaking
  systemVoices() {
    if (!this.canSpeak) return [];
    return speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang) && !NOVELTY.test(v.name));
  },
  pickSystemVoice() {
    const vs = this.systemVoices();
    if (!vs.length) return null;
    if (store.dev.sysVoice) { const v = vs.find(x => x.name === store.dev.sysVoice); if (v) return v; }
    const lang = (store.dev.lang || 'en-GB').toLowerCase();
    const same = vs.filter(v => v.lang.replace('_', '-').toLowerCase() === lang || (lang === 'en-gb' && /united kingdom|\buk\b|british/i.test(v.name)));
    const pool = same.length ? same : vs;
    const score = v => (/(premium|enhanced|natural|neural)/i.test(v.name) ? 4 : 0) + (MALE.test(v.name) && !/female/i.test(v.name) ? 3 : 0) + (/google/i.test(v.name) ? 1 : 0) + (v.localService ? 0.3 : 0);
    return [...pool].sort((a, b) => score(b) - score(a))[0];
  },
  useNeural() {
    const e = store.dev.engine;
    return (e === 'neural' || e === 'auto') && api.voiceReady && !!this.ctx;
  },

  speak(text, { flush = true, lang = '' } = {}) {
    if (!store.dev.speak) return Promise.resolve();
    if (flush) this.stop();
    for (const s of splitSentences(speakable(text))) this.enqueue(s, lang);
    return this.waitIdle();
  },
  enqueue(sentence, lang = '') {
    sentence = speakable(sentence);
    if (!sentence || !store.dev.speak) return;
    if (this.part === 0 && sentence.length > 70) {   // the first words of an answer come out sooner
      const cut = sentence.slice(18, 60).search(/[,;:\u2013\u2014] /);
      if (cut >= 0) { const at = 18 + cut + 1; this.enqueue(sentence.slice(0, at), lang); return this.enqueue(sentence.slice(at).trim(), lang); }
    }
    const item = { text: sentence, lang, audio: this.useNeural() ? this.fetchNeural(sentence, this.gen, this.part++, lang) : null };
    this.queue.push(item);
    if (!this.running) this.run();
  },
  waitIdle() { return this.running || this.queue.length ? new Promise(r => this.idleWaiters.push(r)) : Promise.resolve(); },
  async run() {
    this.running = true;
    const gen = this.gen;
    this.setSpeaking(true);
    while (this.queue.length && gen === this.gen) {
      const item = this.queue.shift();
      try {
        const buf = item.audio ? await item.audio : null;
        if (gen !== this.gen) break;
        if (buf) await this.playBuffer(buf); else await this.speakSystem(item.text);
      } catch (e) { console.warn('speak failed', e); }
    }
    if (gen === this.gen) {
      this.running = false;
      this.setSpeaking(false);
      const w = this.idleWaiters; this.idleWaiters = []; w.forEach(r => r());
    }
  },
  stop() {
    this.gen++;
    this.part = 0;
    // the PC may still be making sentences of what was cut off: tell it to skip them, so the next answer isn't held up
    if (this.making > 0) api.post('/api/tts', { cut: 1, screen: this.screen, answer: this.gen }).catch(() => { });
    this.queue = [];
    try { if (this.canSpeak) speechSynthesis.cancel(); } catch { }
    if (this.nativeTalking) native.post('stopSpeaking');
    try { this.current?.stop(); } catch { }
    this.current = null;
    this.running = false;
    this.setSpeaking(false);
    const w = this.idleWaiters; this.idleWaiters = []; w.forEach(r => r());
  },
  // screen/answer/part: the PC makes sentences in order, newest answer first, and skips what was cut off
  async fetchNeural(text, answer = this.gen, part = 0, lang = '') {
    this.making = (this.making || 0) + 1;
    try {
      let res;
      try {
        const quick = !isHost && store.dev.quickVoice !== false;   // phones: the quick voice, so answers start sooner
      res = await api.req('/api/tts', { method: 'POST', body: { text, speed: store.dev.rate || 1, screen: this.screen, answer, part, ...(lang ? { lang } : {}), ...(quick ? { voice: 'local' } : {}) }, raw: true, timeout: 20000 });
      } catch (e) {
        // the PC didn't answer in time: its standard voice straight away (the device's own voice can be silent in the desktop app)
        if (typeof e?.code === 'number' || answer !== this.gen) return null;   // a real error, or cut off: nothing more to say
        res = await api.req('/api/tts', { method: 'POST', body: { text, speed: store.dev.rate || 1, voice: 'local' }, raw: true, timeout: 15000 });
      }
      const arr = await res.arrayBuffer();
      return await new Promise((ok, bad) => this.ctx.decodeAudioData(arr, ok, bad));
    } catch { return null;
    } finally { this.making--; }
  },
  // Settings: hear a voice before choosing it
  async tryVoice(id, text) {
    this.unlock();
    this.stop();
    try {
      const res = await api.req('/api/tts', { method: 'POST', body: { text, voice: id, speed: store.dev.rate || 1 }, raw: true, timeout: 20000 });
      const arr = await res.arrayBuffer();
      const buf = await new Promise((ok, bad) => this.ctx.decodeAudioData(arr, ok, bad));
      this.setSpeaking(true);
      await this.playBuffer(buf);
    } catch (e) { console.warn('try voice', e); } finally { this.setSpeaking(false); }
  },
  playBuffer(buf) {
    return new Promise(resolve => {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.analyser);
      src.onended = () => { if (this.current === src) this.current = null; resolve(); };
      this.current = src;
      this.lastSystem = null;
      src.start();
    });
  },
  speakSystem(text) {
    if (native.ok) {   // the iPhone app (the PC off): the phone's own best British voice, not the web one (often silent there)
      this.nativeTalking = true;
      return native.call('speak', { text: sayAs(text), rate: store.dev.rate || 1 }, 8000 + text.length * 120)
        .finally(() => { this.nativeTalking = false; });
    }
    if (!this.canSpeak) return sleep(Math.min(4000, text.length * 55));
    text = sayAs(text);
    return new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickSystemVoice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = store.dev.lang || 'en-GB';
      u.rate = store.dev.rate || 1;
      u.pitch = store.dev.pitch ?? 1;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
      u.onend = finish; u.onerror = finish;
      u.onboundary = () => { this.bumps = 1; };
      const guard = setTimeout(finish, 2500 + text.length * 110 / (u.rate || 1));
      this.lastSystem = performance.now();
      speechSynthesis.speak(u);
    });
  },

  // ------------------------------------------------ level for the animation (0..1)
  tick(t) {
    let target = 0;
    if (this.speaking) {
      if (this.current && this.analyser) {
        this.analyser.getByteTimeDomainData(this.buf);
        let sum = 0; for (let i = 0; i < this.buf.length; i++) { const v = (this.buf[i] - 128) / 128; sum += v * v; }
        target = Math.min(1, Math.sqrt(sum / this.buf.length) * 4.2);
      } else {
        this.bumps *= 0.9;
        target = 0.28 + 0.22 * Math.abs(Math.sin(t * 0.011)) * Math.abs(Math.sin(t * 0.0037 + 1)) + this.bumps * 0.35 + Math.random() * 0.08;
      }
    } else if (this.listening) {
      if (this.micAnalyser) {
        this.micAnalyser.getByteTimeDomainData(this.micBuf);
        let sum = 0; for (let i = 0; i < this.micBuf.length; i++) { const v = (this.micBuf[i] - 128) / 128; sum += v * v; }
        target = Math.min(1, Math.sqrt(sum / this.micBuf.length) * 6);
      } else target = 0.12 + Math.random() * 0.06;
    }
    this.level += (target - this.level) * (target > this.level ? 0.45 : 0.12);
    return this.level;
  },

  async openMic() {
    if (this.micAnalyser || iOS || native.ok || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext || !this.ctx) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const src = this.ctx.createMediaStreamSource(stream);
      this.micAnalyser = this.ctx.createAnalyser();
      this.micAnalyser.fftSize = 512;
      this.micBuf = new Uint8Array(512);
      src.connect(this.micAnalyser);
    } catch { /* level stays simulated */ }
  },

  // ------------------------------------------------ listening
  listen(opts = {}) {
    const eng = this.sttEngine();
    if (eng === 'native') return this.listenNative(opts);
    if (eng === 'whisper') return this.listenWhisper(opts);
    return this.listenBrowser(opts);
  },

  async listenNative({ onInterim, timeout = 9000, lang } = {}) {
    this.cancelListen();
    this._partial = onInterim || null;
    this.recKind = 'native';
    this.rec = { stop: () => native.post('finishListening'), abort: () => native.post('stopListening') };
    this.setListening(true);
    const mine = this.rec;
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));   // show it's listening first: starting the microphone holds the app up
    if (this.rec !== mine) throw Object.assign(new Error('aborted'), { code: 'aborted' });
    const r = await native.call('listen', { timeout, lang: lang || store.dev.lang || 'en-GB' }, timeout + 15000);
    if (this.rec === mine) { this._partial = null; this.rec = null; this.setListening(false); }   // (not when a newer listen has taken over)
    if (r && r.error) throw Object.assign(new Error(r.error), { code: r.error });
    return (r?.text || '').trim();
  },

  async ensureMic() {
    if (this.micStream && this.micStream.getAudioTracks().some(t => t.readyState === 'live')) return this.micStream;
    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (this.ctx) {
      const src = this.ctx.createMediaStreamSource(this.micStream);
      this.micAnalyser = this.ctx.createAnalyser();
      this.micAnalyser.fftSize = 1024;
      this.micBuf = new Uint8Array(1024);
      src.connect(this.micAnalyser);
    }
    return this.micStream;
  },
  micLevel() {
    if (!this.micAnalyser) return 0;
    this.micAnalyser.getByteTimeDomainData(this.micBuf);
    let sum = 0; for (let i = 0; i < this.micBuf.length; i++) { const v = (this.micBuf[i] - 128) / 128; sum += v * v; }
    return Math.sqrt(sum / this.micBuf.length);
  },

  // Records until you stop talking, then Whisper on the computer turns it into words.
  // The pause that ends your turn is the one set on the PC (Settings: wait for me to finish), plus a little, because
  // here nothing reads what you've said until you stop.
  listenWhisper({ onInterim, timeout = 9000, silenceMs = Math.round((api.info?.ear?.pause || 0.9) * 1000) + 350, maxMs = 45000 } = {}) {
    this.cancelListen();
    return new Promise(async (resolve, reject) => {
      let stream;
      try { stream = await this.ensureMic(); } catch { return reject(Object.assign(new Error('not-allowed'), { code: 'not-allowed' })); }
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
      let rec;
      try { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); } catch (e) { return reject(e); }
      const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const t0 = performance.now();
      let speechAt = 0, lastVoice = 0, floor = 0.006, n = 0, done = false, iv = 0;
      const finish = keep => {
        if (done) return;
        done = true; clearInterval(iv);
        if (this.rec === handle) this.rec = null;
        this.setListening(false);
        rec.onstop = async () => {
          if (!keep || !speechAt) return resolve('');
          onInterim?.('…');
          try { resolve((await api.stt(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }))).trim()); }
          catch (e) { reject(Object.assign(e, { code: e.code === 503 ? 'starting' : 'network' })); }
        };
        try { rec.stop(); } catch { resolve(''); }
      };
      const handle = { stop: () => finish(true), abort: () => finish(false) };
      this.rec = handle; this.recKind = 'whisper';
      iv = setInterval(() => {
        const now = performance.now(), lvl = this.micLevel();
        if (now - t0 < 300) { floor = Math.max(0.004, (floor * n + lvl) / (++n)); return; }
        const thr = Math.max(0.02, floor * 3.2);
        if (lvl > thr) { if (!speechAt) speechAt = now; lastVoice = now; }
        if (speechAt && now - lastVoice > silenceMs) return finish(true);
        if (!speechAt && now - t0 > timeout) return finish(false);
        if (now - t0 > maxMs) return finish(true);
      }, 40);
      try { rec.start(250); this.setListening(true); } catch (e) { clearInterval(iv); reject(e); }
    });
  },

  // While ATLAS talks, listen for you starting to speak, so you can interrupt.
  watchBargeIn(onSpeech) {
    this.stopBargeIn();
    if (!this.micAnalyser || store.dev.bargeIn === false) return;
    let hot = 0;
    const started = performance.now();
    this.bargeIv = setInterval(() => {
      if (!this.speaking) { if (performance.now() - started > 1500) this.stopBargeIn(); return; }
      const lvl = this.micLevel();
      hot = lvl > 0.085 ? hot + 40 : Math.max(0, hot - 25);
      if (hot >= 400) { this.stopBargeIn(); onSpeech(); }
    }, 40);
  },
  stopBargeIn() { clearInterval(this.bargeIv); this.bargeIv = 0; },

  listenBrowser({ onInterim, timeout = 9000, lang } = {}) {
    if (!this.browserSR) return Promise.reject(Object.assign(new Error('unsupported'), { code: 'unsupported' }));
    this.cancelListen();
    this.openMic();
    this.recKind = 'browser';
    return new Promise((resolve, reject) => {
      const rec = new SR();
      this.rec = rec;
      rec.lang = lang || store.dev.lang || 'en-GB';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      let final = '', interim = '', done = false, timer;
      const finish = (val, err) => {
        if (done) return;
        done = true; clearTimeout(timer);
        if (this.rec === rec) this.rec = null;
        this.setListening(false);
        if (err) reject(err); else resolve((val || '').trim());
      };
      rec.onresult = e => {
        interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) final += r[0].transcript; else interim += r[0].transcript;
        }
        onInterim?.((final + ' ' + interim).trim());
        clearTimeout(timer);
        timer = setTimeout(() => { try { rec.stop(); } catch { } }, 2500);
      };
      rec.onerror = e => {
        if (e.error === 'no-speech' || e.error === 'aborted') finish(final || interim);
        else finish('', Object.assign(new Error(e.error), { code: e.error }));
      };
      rec.onend = () => finish(final || interim);
      timer = setTimeout(() => { try { rec.stop(); } catch { } }, timeout);
      try { rec.start(); this.setListening(true); } catch (e) { finish('', e); }
    });
  },
  cancelListen() {
    const r = this.rec; this.rec = null;
    if (r) { try { r.abort(); } catch { } }
    if (native.ok) native.post('stopListening');
    this.setListening(false);
  },

  // Does this text start with a wake phrase? Returns the rest of the sentence, or null. Strict like the PC: whole words,
  // the name first, and no everyday-word phrases ("hello" was waking it).
  matchWake(text) {
    const p = store.d.profile;
    const strict = api.info?.ear?.strict !== false;
    return matchWakeText(text, wakePhrases(p.assistant || 'ATLAS', p.wake || [], strict));
  },
};

if (voice.canSpeak) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => voice.emit());
}

native.on('partial', t => voice._partial?.(typeof t === 'string' ? t : String(t?.text ?? '')));
native.on('listening', on => voice.setListening(on !== null && typeof on === 'object' ? !!on.on : !!on));


// how to say names the device's voice gets wrong (the PC's voice does the same on its side)
const SAY_AS = { Chislehurst: 'Chizzle-hurst', Leicester: 'Lester', Worcester: 'Wooster', Gloucester: 'Gloster', Greenwich: 'Grennitch',
  Woolwich: 'Woollitch', Dulwich: 'Dullitch', Chiswick: 'Chizzick', Southwark: 'Sutherk', Marylebone: 'Marlee-bone', Holborn: 'Hoe-bun',
  Thames: 'Temz', Eltham: 'Eltum', Beckenham: 'Beckenum', Norwich: 'Norritch', Warwick: 'Worrick', Edinburgh: 'Edin-burra', ATLAS: 'Atlas' };
export function sayAs(text) {
  const table = { ...SAY_AS, ...(store.d.pronounce || {}) };
  const low = {}; for (const [k, v] of Object.entries(table)) if (k && v) low[k.toLowerCase()] = v;
  const keys = Object.keys(table).filter(k => k && table[k]).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!keys.length || !text) return text;
  return String(text).replace(new RegExp('\\b(' + keys.join('|') + ')\\b', 'gi'), w => table[w] || low[w.toLowerCase()] || w);
}

// Talks to the ATLAS server on your computer.
const TOKEN_KEY = 'atlas.token';
let token = '';
try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { }

export const isHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

// The iPhone app runs this page from its own copy (atlas://app) so it still opens, with your design, when the PC is
// off. Then every request goes to the PC by its address.
const PARAMS = new URLSearchParams(location.search);
export const localCopy = location.protocol === 'atlas:';
if (localCopy && PARAMS.get('pc')) { try { localStorage.setItem('atlas.pc', PARAMS.get('pc')); } catch { } }
let pcHost = ''; try { pcHost = PARAMS.get('pc') || localStorage.getItem('atlas.pc') || ''; } catch { }
const urlOf = h => `https://${h.includes(':') && !h.startsWith('[') ? '[' + h + ']' : h}:8766`;
export let BASE = localCopy && pcHost ? urlOf(pcHost) : '';

// Your PC has two addresses: one on your home Wi-Fi, and one on Tailscale that works anywhere. The PC tells the phone both
// (/api/info "hosts"), and whichever answers first is used: at the start, and again whenever the PC stops answering.
let hosts = []; try { hosts = JSON.parse(localStorage.getItem('atlas.hosts') || '[]').filter(h => typeof h === 'string'); } catch { }
let picking = null, pickedAt = 0;
function saveHosts(list) {
  if (!localCopy || !Array.isArray(list) || !list.length) return;
  hosts = list.filter(h => typeof h === 'string' && /^[\d.]+$/.test(h)).slice(0, 5);
  try { localStorage.setItem('atlas.hosts', JSON.stringify(hosts)); } catch { }
}
function pick() {
  const all = [...new Set([pcHost, ...hosts].filter(Boolean))];
  if (!localCopy || all.length < 2) return Promise.resolve(false);
  if (picking) return picking;
  pickedAt = Date.now();
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 5000);
  picking = Promise.any(all.map(async h => {
    const r = await fetch(urlOf(h) + '/api/ping', { signal: ctl.signal, cache: 'no-store' });
    if ((await r.json()).name !== 'ATLAS') throw new Error('not ATLAS');
    return h;
  })).then(h => { BASE = urlOf(h); return true; }, () => false).finally(() => { clearTimeout(timer); ctl.abort(); picking = null; });
  return picking;
}
pick();

export const api = {
  online: false,
  paired: true,
  info: null,
  listeners: new Set(),

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { this.listeners.forEach(fn => { try { fn(this); } catch (e) { console.error(e); } }); },
  setToken(t) { token = t; try { localStorage.setItem(TOKEN_KEY, t); } catch { } },

  async req(path, { method = 'GET', body, timeout = 15000, raw = false, signal } = {}) {
    if (picking) await picking;   // finding which address works (5 seconds at most)
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    if (signal) signal.addEventListener('abort', () => ctl.abort());
    try {
      const res = await fetch(BASE + path, {
        method, signal: ctl.signal, cache: 'no-store',
        headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-Atlas-Token': token } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      this.setOnline(true);
      if (res.status === 401) { this.paired = false; this.emit(); throw Object.assign(new Error('not paired'), { code: 401 }); }
      if (raw) { if (!res.ok) throw Object.assign(new Error('http ' + res.status), { code: res.status }); return res; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || 'http ' + res.status), { code: res.status, data });
      return data;
    } catch (e) {
      if (e.name === 'AbortError' && !signal?.aborted) e.code = 'timeout';
      if (e instanceof TypeError || e.code === 'timeout') { this.setOnline(false); if (Date.now() - pickedAt > 4000) pick(); }
      throw e;
    } finally { clearTimeout(timer); }
  },
  get(path, opts) { return this.req(path, opts); },
  post(path, body, opts) { return this.req(path, { ...opts, method: 'POST', body: body ?? {} }); },

  setOnline(v) { if (this.online !== v) { this.online = v; this.emit(); } },

  async refreshInfo() {
    try {
      this.info = await this.get('/api/info', { timeout: 6000 });
      this.paired = !!this.info.paired;
      saveHosts(this.info.hosts);
      this.emit();
    } catch { this.info = this.info || null; }
    return this.info;
  },

  async pair(pin) {
    const r = await this.post('/api/pair', { pin: String(pin).trim(), device: navigator.userAgent.includes('iPhone') ? 'iPhone' : navigator.userAgent.includes('Android') ? 'Android phone' : 'device' });
    this.setToken(r.token);
    this.paired = true;
    await this.refreshInfo();
    return true;
  },

  // Streams the AI's reply. onPiece(text) for each chunk. Returns the full text.
  async chat(messages, { onPiece, vision = false, json = false, signal } = {}) {
    const res = await this.req('/api/chat', { method: 'POST', body: { messages, vision, json, stream: true }, raw: true, timeout: 180000, signal });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', full = '';
    for (; ;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.t === 'c') { full += ev.d; onPiece?.(ev.d, full); }
        else if (ev.t === 'err') throw Object.assign(new Error(ev.d), { code: 'ai' });
      }
    }
    return full;
  },

  // Talks to the agent: it streams events (text pieces, cards, actions, tool use) until 'done'.
  async agent(body, onEvent, { signal } = {}) {
    const res = await this.req('/api/agent', { method: 'POST', body, raw: true, timeout: 240000, signal });
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', last = null;
    for (; ;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        last = ev;
        if (ev.type === 'error') throw Object.assign(new Error(ev.error), { code: 'ai', friendly: true });
        onEvent?.(ev);
      }
    }
    return last;
  },

  // Sends recorded speech to Whisper on the computer. Returns the words.
  async stt(blob) {
    const res = await fetch(BASE + '/api/stt?lang=' + encodeURIComponent((navigator.language || 'en').slice(0, 2)), {
      method: 'POST', body: blob, cache: 'no-store',
      headers: { 'Content-Type': blob.type || 'audio/webm', ...(token ? { 'X-Atlas-Token': token } : {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'stt failed'), { code: res.status });
    return data.text || '';
  },

  async upload(file) {
    const res = await fetch(BASE + '/api/upload', { method: 'POST', body: file, headers: { 'X-Filename': encodeURIComponent(file.name || 'from-phone'), ...(token ? { 'X-Atlas-Token': token } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'upload failed');
    return data;
  },

  get token() { return token; },
  url(path) { return BASE + path; },
  get ai() { return this.info?.ai || {}; },
  get aiReady() { return !!(this.online && this.info?.ai?.running && this.info.ai.model); },
  get earsReady() { return !!(this.online && this.info?.ears?.ready); },
  get voiceReady() { return !!(this.online && this.info?.voice?.ready); },
};

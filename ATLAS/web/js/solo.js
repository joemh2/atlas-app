// ATLAS on the phone alone: when the PC is off or out of reach, the phone talks to Claude itself.
// The key comes from the PC (Settings > AI on the PC holds it) while they're connected, and stays on this phone only.
// Notes, lists, reminders and memories made here go into the same store, so the PC picks them up when it's back.
import { store } from './store.js';
import { evaluate } from './calc.js';

const KEY = 'atlas.solo';
const API = 'https://api.anthropic.com/v1/messages';
const DAY_LIMIT = 300;   // requests a day from the phone alone: a safety net against a runaway loop
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { } };

const WX = { 0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'foggy', 48: 'foggy', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains',
  80: 'light showers', 81: 'showers', 82: 'heavy showers', 85: 'snow showers', 86: 'snow showers', 95: 'thunderstorms', 96: 'thunderstorms with hail', 99: 'thunderstorms with hail' };

const S = (description, extra) => ({ type: 'string', description, ...(extra || {}) });
const TOOLS = [
  { name: 'weather', description: "Current weather and the next 3 days. Without a place: the user's home.", input_schema: { type: 'object', properties: { place: S('Town or city, e.g. "Paris"') } } },
  { name: 'add', description: 'Add a note, a to-do, shopping items, or something to remember about the user.', input_schema: { type: 'object', properties: { kind: S('What to add to', { enum: ['note', 'todo', 'shopping', 'memory'] }), text: S('The text (for shopping: items separated by commas)') }, required: ['kind', 'text'] } },
  { name: 'list', description: "Read the user's notes, to-dos, shopping list, reminders or remembered facts.", input_schema: { type: 'object', properties: { kind: S('Which', { enum: ['notes', 'todos', 'shopping', 'reminders', 'memory'] }) }, required: ['kind'] } },
  { name: 'reminder', description: 'Set a reminder at a date and time (it alerts on this phone).', input_schema: { type: 'object', properties: { text: S('What to remind about'), at: S('When, as an ISO 8601 local date-time, e.g. 2026-12-21T09:00') }, required: ['text', 'at'] } },
  { name: 'timer', description: 'Start a countdown timer on this phone.', input_schema: { type: 'object', properties: { seconds: { type: 'number', description: 'Length in seconds' }, label: S('Optional name') }, required: ['seconds'] } },
  { name: 'calculate', description: 'Exact arithmetic (use it rather than doing sums in your head).', input_schema: { type: 'object', properties: { expression: S('e.g. 17.5% of 2400, or (12*7)+3') }, required: ['expression'] } },
  { name: 'time_in', description: 'The current time somewhere, from its IANA time zone.', input_schema: { type: 'object', properties: { zone: S('e.g. America/New_York, Asia/Tokyo') }, required: ['zone'] } },
  { name: 'wake_pc', description: "Switch the user's PC on (Wake-on-LAN), so ATLAS's full powers come back.", input_schema: { type: 'object', properties: {} } },
];

export const solo = {
  hooks: { timer: null, wake: null, here: null },   // set by the app

  settings() { return read(); },
  on() { return read().on !== false; },
  setOn(v) { write({ ...read(), on: !!v }); },
  ready() { const s = read(); return s.on !== false && (!!s.key || this.local()); },
  // 4.6: the iPhone's own AI (iOS 26) when there's no Claude key or no internet
  local() { return !!(window.webkit?.messageHandlers?.atlas && window.__atlasLocalAI); },
  async askLocal(text, history = []) {
    const { native } = await import('./native.js');
    const recent = history.slice(-6).filter(h => h && typeof h.content === 'string').map(h => `${h.role === 'user' ? 'They said' : 'You said'}: ${h.content.slice(0, 400)}`).join('\n');
    const r = await native.call('localAI', { system: this.system() + '\nYou have no internet and no tools right now: answer from what you know, briefly, and say so if something needs the internet.', prompt: (recent ? recent + '\n\n' : '') + text }, 30000);
    return r && r.ok && r.text ? r.text.trim() : "I can't think that one through without the internet or your PC. Try again when either is back.";
  },
  forget() { write({ on: read().on }); },
  /** Typed in on the phone (Settings), for when the PC can't hand its key over. */
  setKey(k) { k = String(k || '').trim(); if (!/^sk-ant-[\w-]{20,}$/.test(k)) return false; write({ ...read(), key: k, own: true, t: Date.now() }); return true; },

  /** While connected to the PC: keep a copy of its Claude key (and which models) for when it's off. */
  async sync(api) {
    if (!this.on()) return;
    try {
      const r = await api.get('/api/solo', { timeout: 6000 });
      if (r && r.key) write({ ...read(), key: r.key, fast: r.fast, big: r.big, t: Date.now() });
      else if (r && r.none) write({ on: read().on });   // the PC has no Claude key (any more)
    } catch { }
  },

  system() {
    const p = store.d.profile || {}, now = new Date();
    const mem = (store.d.memory || []).slice(-25).map(m => '- ' + m.text).join('\n');
    const rem = (store.d.reminders || []).filter(r => !r.done && r.at > Date.now()).slice(0, 8).map(r => `- ${r.text} (${new Date(r.at).toLocaleString('en-GB')})`).join('\n');
    return [
      `You are ${p.assistant || 'ATLAS'}, ${p.name || 'the user'}'s personal AI assistant. Personality: a composed, quick-witted British butler: warm, capable, with dry humour.`,
      `Right now you're running on their iPhone on its own, because their PC (where your full powers live: PC control, smart home, email, the local AI) is off or out of reach. You can still talk, search the web, check the weather, do sums, and handle notes, lists, reminders and timers. If they need the PC, offer to switch it on (wake_pc).`,
      'Your answers are usually spoken aloud: plain spoken English, no markdown, no lists unless asked. Usually one to three sentences; longer only when they ask for detail.',
      "Never apologise or run yourself down. If an earlier reply was wrong (some come from quick built-in commands), just give the right answer now. Act on the most likely meaning of what they said; speech recognition mishears words.",
      `Now: ${now.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}. Home: ${p.city || 'unknown'}. Units: ${p.units === 'us' ? 'US' : 'UK (Celsius, miles)'}.`,
      mem ? 'What you know about them:\n' + mem : '',
      rem ? 'Upcoming reminders:\n' + rem : '',
    ].filter(Boolean).join('\n\n');
  },

  count() {
    const s = read(), day = new Date().toDateString();
    const n = s.day === day ? (s.n || 0) + 1 : 1;
    write({ ...s, day, n });
    return n;
  },

  async call(body) {
    const s = read();
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': s.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || 'HTTP ' + res.status;
      if (res.status === 401) this.forget();
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return data;
  },

  /** A photo question with the PC off (fridge chef, "what is this?"). */
  async see(b64, prompt) {
    if (!this.ready()) throw new Error('no key');
    if (this.count() > DAY_LIMIT) return "I've done a lot on my own today, so I'm pausing until your PC is back to keep the cost down.";
    const s = read();
    const r = await this.call({
      model: s.fast || 'claude-haiku-5-5', max_tokens: 700,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: prompt }] }],
    });
    return (r.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
  },

  /** Answer one request. history: [{role, content}] of plain text turns. */
  async ask(text, history = []) {
    if (!this.ready()) throw new Error('no key');
    const s0 = read();
    if (this.local() && (!s0.key || navigator.onLine === false)) return this.askLocal(text, history);
    if (this.count() > DAY_LIMIT) return "I've done a lot on my own today, so I'm pausing until your PC is back to keep the cost down.";
    const s = read();
    const hard = text.length > 160 || /\b(explain|plan|compare|why|write|draft|essay|analy[sz]e|step by step|think)\b/i.test(text);
    const model = hard ? (s.big || 'claude-sonnet-5-6') : (s.fast || 'claude-haiku-5-5');
    const msgs = history.slice(-10).filter(h => h && h.content && (h.role === 'user' || h.role === 'assistant'))
      .map(h => ({ role: h.role, content: String(h.content).slice(0, 4000) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    msgs.push({ role: 'user', content: text });
    const tools = [...TOOLS, { type: 'web_search_20250305', name: 'web_search', max_uses: 3 }];
    for (let step = 0; step < 8; step++) {
      const r = await this.call({ model, max_tokens: hard ? 1500 : 700, system: this.system(), messages: msgs, tools });
      const content = r.content || [];
      msgs.push({ role: 'assistant', content });
      if (r.stop_reason === 'pause_turn') continue;   // a long web search: let it carry on
      const uses = content.filter(c => c.type === 'tool_use');
      if (r.stop_reason !== 'tool_use' || !uses.length) {
        return content.filter(c => c.type === 'text').map(c => c.text).join('').replace(/\s+\n/g, '\n').trim() || 'Done.';
      }
      const results = [];
      for (const u of uses) {
        let out;
        try { out = await this.run(u.name, u.input || {}); } catch (e) { out = { error: String(e.message || e) }; }
        results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out).slice(0, 6000) });
      }
      msgs.push({ role: 'user', content: results });
    }
    return "I couldn't finish that one on my own.";
  },

  async run(name, a) {
    const p = store.d.profile || {};
    if (name === 'weather') {
      let lat = p.lat, lon = p.lon, place = p.city || 'home';
      if (a.place) {
        const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=' + encodeURIComponent(a.place))).json();
        const h = g.results?.[0];
        if (!h) return { error: "Couldn't find " + a.place };
        lat = h.latitude; lon = h.longitude; place = [h.name, h.admin1, h.country].filter(Boolean).join(', ');
      }
      if (lat == null) { const here = await this.hooks.here?.(); lat = here?.lat; lon = here?.lon; }
      if (lat == null) return { error: 'No location: ask which town.' };
      const us = p.units === 'us';
      const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3${us ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '&wind_speed_unit=mph'}`)).json();
      const d = w.daily || {};
      return { place, now: { temp: w.current?.temperature_2m, feels: w.current?.apparent_temperature, sky: WX[w.current?.weather_code] || '', wind_mph: w.current?.wind_speed_10m },
        days: (d.time || []).map((t, i) => ({ date: t, sky: WX[d.weather_code[i]] || '', high: d.temperature_2m_max[i], low: d.temperature_2m_min[i], rain_chance: d.precipitation_probability_max[i] })),
        units: us ? 'F' : 'C' };
    }
    if (name === 'add') {
      const t = String(a.text || '').trim();
      if (!t) return { error: 'Nothing to add' };
      const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
      if (a.kind === 'note') store.add('notes', { text: cap(t) });
      else if (a.kind === 'memory') store.add('memory', { text: cap(t), source: 'you' });
      else if (a.kind === 'shopping') t.split(/,|\band\b/).map(x => x.trim()).filter(Boolean).forEach(x => store.add('shopping', { text: cap(x), done: false }));
      else store.add('todos', { text: cap(t), done: false });
      return { ok: true };
    }
    if (name === 'list') {
      const k = a.kind, arr = store.d[k] || [];
      if (k === 'reminders') return arr.filter(r => !r.done).map(r => ({ text: r.text, at: r.at ? new Date(r.at).toLocaleString('en-GB') : null }));
      return arr.filter(x => !x.done).slice(-30).map(x => x.text);
    }
    if (name === 'reminder') {
      const at = Date.parse(a.at);
      if (!at || at < Date.now() - 60e3) return { error: 'That time has passed or I could not read it.' };
      store.add('reminders', { text: String(a.text || 'Reminder'), at, done: false });
      return { ok: true, at: new Date(at).toLocaleString('en-GB') };
    }
    if (name === 'timer') {
      const sec = Math.max(1, Math.min(86400, Math.round(Number(a.seconds) || 0)));
      if (!this.hooks.timer) return { error: 'Timers are not available' };
      this.hooks.timer(sec, a.label || '');
      return { ok: true, seconds: sec };
    }
    if (name === 'calculate') {
      const v = evaluate(String(a.expression || ''));
      return v == null || Number.isNaN(v) ? { error: "Couldn't work that out" } : { result: v };
    }
    if (name === 'time_in') {
      try { return { time: new Date().toLocaleString('en-GB', { timeZone: a.zone, weekday: 'long', hour: '2-digit', minute: '2-digit' }) }; } catch { return { error: 'Unknown time zone' }; }
    }
    if (name === 'wake_pc') {
      if (!this.hooks.wake) return { error: "I can't send the wake-up signal from here." };
      this.hooks.wake();
      return { ok: true, note: 'Wake signal sent; the PC takes a minute or so to start.' };
    }
    return { error: 'Unknown tool ' + name };
  },
};

// Your data. Kept on this device and synced through the computer so phone and PC share it.
import { api, isHost } from './api.js';
import { uid, dayKey } from './util.js';

const KEY = 'atlas.data.v1', META = 'atlas.meta.v1', DEV = 'atlas.device.v1', REV = 'atlas.rev.v1';

export const SHARED_DEFAULTS = {
  profile: { name: 'Joe', hon: 'sir', assistant: 'ATLAS', wake: ['atlas', 'hey atlas', 'okay atlas'], birthday: '0000-11-12', city: 'Chislehurst', lat: 51.4167, lon: 0.0667, units: 'uk', clock24: true, team: '', watch: [] },
  goals: { kcal: 2000, protein: 120, water: 8 },
  notes: [], todos: [], shopping: [], reminders: [], alarms: [], food: {}, water: {}, weight: [], memory: [], contacts: [], countdowns: [],
  events: [], lists: {}, ping: null, geo: [], deliveries: null, guestmode: null, upgrade: null,
  research: [], diary: [], watch: [], notice: null, beam: null, netdevices: [], pilot: null, mode: null,
  lessons: [], shortcuts: [], proposals: [], reroute: [], growth: {}, pronounce: {},
  routines: [
    { id: 'r-home', trigger: "i'm home, im home, i am home, i'm back", say: 'Welcome home{hon}.', steps: ['weather', 'what are my reminders'] },
    { id: 'r-night', trigger: 'goodnight, good night, night night', say: 'Goodnight{hon}. Sleep well.', steps: ["what's the weather tomorrow", 'what alarms do i have'] },
    { id: 'r-gym', trigger: 'workout mode, gym time, workout time', say: "Workout mode. Let's get to it{hon}.", steps: ['set a 45 minute timer called workout'] },
  ],
  apps: {},
  spending: [], budgets: {}, ious: [], parking: null,   // 4.5: money and where you parked
};

export const DEVICE_DEFAULTS = {
  engine: 'auto', sysVoice: '', rate: 1, pitch: 0.95, speak: true, sounds: true, theme: 'starlight', motion: 'full', look: 'meridian',
  handsFree: false, followUp: true, lang: 'en-GB', tab: 'log', camera: false, booted: false, id: '',
  view: 'home', stt: 'auto', bargeIn: true, remoteMode: 'pad', screenQ: 'low', liveType: false,
};

const SYNCED = Object.keys(SHARED_DEFAULTS);
const clone = o => JSON.parse(JSON.stringify(o));
const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

export const store = {
  d: clone(SHARED_DEFAULTS),
  meta: {},
  dev: { ...DEVICE_DEFAULTS },
  rev: 0,
  dirty: new Set(),
  listeners: new Set(),
  pushTimer: null,

  load() {
    const saved = read(KEY, {});
    for (const k of SYNCED) if (saved[k] !== undefined) this.d[k] = saved[k];
    this.d.profile = { ...SHARED_DEFAULTS.profile, ...this.d.profile };
    this.d.goals = { ...SHARED_DEFAULTS.goals, ...this.d.goals };
    this.meta = read(META, {});
    this.dev = { ...DEVICE_DEFAULTS, ...read(DEV, {}) };
    if (!this.dev.id) { this.dev.id = uid(); write(DEV, this.dev); }
    this.rev = read(REV, 0);
  },
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit(keys) { this.listeners.forEach(fn => { try { fn(keys); } catch (e) { console.error(e); } }); },
  saveLocal() { write(KEY, this.d); write(META, this.meta); write(REV, this.rev); },

  get(k) { return this.d[k]; },
  set(k, v) {
    this.d[k] = v;
    this.meta[k] = Date.now();
    if (k === 'food') this.prune();
    this.saveLocal();
    this.dirty.add(k);
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.push(), 400);
    this.emit([k]);
  },
  update(k, fn) { const v = clone(this.d[k]); const r = fn(v); this.set(k, r === undefined ? v : r); },
  add(k, item) { const it = { id: uid(), t: Date.now(), ...item }; this.update(k, arr => { arr.push(it); }); return it; },
  remove(k, id) { this.update(k, arr => arr.filter(x => x.id !== id)); },
  setDev(k, v) { this.dev[k] = v; write(DEV, this.dev); this.emit(['dev:' + k]); },

  prune() {
    const cutoff = dayKey(new Date(Date.now() - 120 * 86400000));
    for (const day of Object.keys(this.d.food)) if (day < cutoff) delete this.d.food[day];
    for (const day of Object.keys(this.d.water)) if (day < cutoff) delete this.d.water[day];
  },

  async push() {
    if (!this.dirty.size) return;
    const keys = [...this.dirty];
    const cols = {};
    for (const k of keys) cols[k] = { v: this.d[k], t: this.meta[k] || Date.now() };
    try {
      const r = await api.req('/api/state', { method: 'PUT', body: { cols }, timeout: 10000 });
      keys.forEach(k => this.dirty.delete(k));
      if (r.rev) { this.rev = Math.max(this.rev, r.rev); write(REV, this.rev); }
    } catch { /* stays dirty; retried on next sync */ }
  },

  async pull(full = false) {
    try {
      const r = await api.get('/api/state?since=' + (full ? 0 : this.rev), { timeout: 8000 });
      const changed = [];
      for (const [k, item] of Object.entries(r.cols || {})) {
        if (!SYNCED.includes(k)) continue;
        const localT = this.meta[k] || 0;
        if (item.t >= localT) {
          if (item.t !== localT || full) { this.d[k] = item.v; this.meta[k] = item.t; changed.push(k); }
          this.dirty.delete(k);
        } else this.dirty.add(k);
      }
      if (full) for (const k of SYNCED) if (!(k in (r.cols || {})) && this.meta[k]) this.dirty.add(k);
      this.rev = r.rev || this.rev;
      if (changed.length) {
        this.d.profile = { ...SHARED_DEFAULTS.profile, ...this.d.profile };
        this.d.goals = { ...SHARED_DEFAULTS.goals, ...this.d.goals };
        this.saveLocal(); this.emit(changed);
      } else write(REV, this.rev);
      if (this.dirty.size) await this.push();
      return true;
    } catch { return false; }
  },

  startSync() {
    this.pull(true);
    setInterval(() => { if (!document.hidden || isHost) this.pull(); }, 4000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.pull(); });
  },

  // helpers
  today() { return dayKey(); },
  foodToday(day = dayKey()) { return this.d.food[day] || []; },
  totals(day = dayKey()) {
    const items = this.foodToday(day);
    return { kcal: Math.round(items.reduce((s, x) => s + (x.kcal || 0), 0)), protein: Math.round(items.reduce((s, x) => s + (x.protein || 0), 0) * 10) / 10, count: items.length };
  },
  waterToday(day = dayKey()) { return this.d.water[day] || 0; },
};

store.load();

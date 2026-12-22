// The dashboard and the section views: navigation, live panels and polling.
import { $, $$, esc, fmtTime, fmtDur, relDay, dayKey, sleep } from './util.js';
import { I, wxIcon } from './icons.js';
import { store } from './store.js';
import { api, isHost } from './api.js';
import { core } from './core.js';
import { native } from './native.js';
import { ui } from './ui.js';

export const VIEWS = [
  ['home', 'Home', 'home'], ['remote', 'Remote', 'remote'], ['devices', 'Devices', 'bulb'], ['plans', 'Plans', 'calendar'],
  ['research', 'Research', 'flask'], ['brain', 'Learning', 'brain'], ['health', 'Health', 'heart'], ['system', 'System', 'chip'],
];
const PHONE_TABS = [['home', 'Home', 'home'], ['remote', 'Remote', 'remote'], ['talk', 'Talk', 'mic'], ['devices', 'Devices', 'bulb'], ['more', 'More', 'grid']];
const DEV_ICON = { light: 'bulb', plug: 'plug', fan: 'fan', cover: 'blinds', scene: 'scene', thermostat: 'thermo', media: 'tv', vacuum: 'sparkle' };
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const nf1 = n => (n == null ? '–' : (Math.round(n * 10) / 10).toLocaleString('en-GB'));
const P = () => store.d.profile;

function ringGauge(v, label, unit = '%', max = 100, warn = 85) {
  const C = 2 * Math.PI * 23, p = v == null ? 0 : Math.max(0, Math.min(1, v / max));
  const col = v != null && v >= warn ? 'var(--warn)' : 'var(--acc)';
  return `<div class="gauge-s"><svg viewBox="0 0 58 58" aria-hidden="true"><circle cx="29" cy="29" r="23" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="3"/>
    <circle cx="29" cy="29" r="23" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="butt" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - p)).toFixed(1)}" transform="rotate(-90 29 29)"/>
    <text x="29" y="33" text-anchor="middle" font-size="12" fill="currentColor" font-family="Atlas Mono, monospace">${v == null ? '–' : Math.round(v)}${v == null ? '' : unit === '°' ? '°' : ''}</text></svg><span>${esc(label)}</span></div>`;
}

const sortJobs = (list) => [...(list || [])].sort((a, b) => (b.status === 'running') - (a.status === 'running') || (b.created || 0) - (a.created || 0));

function fmtRate(kb) {
  if (kb == null) return '–';
  return kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB/s' : Math.round(kb) + ' KB/s';
}

function spark(cv, vals, max) {
  if (!cv) return;
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (!r.width) return;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const w = r.width, h = r.height, cs = getComputedStyle(document.documentElement);
  const acc = cs.getPropertyValue('--acc').trim() || '#ff8a1f';
  const pts = vals.slice(-150), n = pts.length, top = max || Math.max(1, ...pts.filter(v => v != null)) * 1.15;
  g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
  for (const y of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(0, Math.round(h * y) + 0.5); g.lineTo(w, Math.round(h * y) + 0.5); g.stroke(); }
  if (n < 2) return;
  const x = i => (i / (150 - 1)) * w + (w - (n - 1) / (150 - 1) * w), y = v => h - 1 - Math.min(1, (v || 0) / top) * (h - 3);
  g.beginPath(); let started = false;
  pts.forEach((v, i) => { if (v == null) return; if (!started) { g.moveTo(x(i), y(v)); started = true; } else g.lineTo(x(i), y(v)); });
  g.strokeStyle = acc; g.lineWidth = 1.2; g.stroke();
  g.lineTo(x(n - 1), h); g.lineTo(x(pts.findIndex(v => v != null)), h); g.closePath();
  g.fillStyle = acc.startsWith('#') ? acc + '1f' : 'rgba(255,138,31,.12)'; g.fill();
}

function bdayLine() {
  const b = P().birthday || '';
  if (b.length !== 10) return '';
  const now = new Date(), d = new Date(now.getFullYear(), +b.slice(5, 7) - 1, +b.slice(8, 10));
  if (d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(now.getFullYear() + 1);
  const days = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400e3);
  return days === 0 ? '<p class="small" style="margin:10px 0 0;color:var(--acc)">● Birthday today</p>' : days <= 30 ? `<p class="small muted" style="margin:10px 0 0">Birthday in ${days} day${days === 1 ? '' : 's'}</p>` : '';
}

function ago(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' minutes ago';
  if (s < 86400) return Math.round(s / 3600) + (Math.round(s / 3600) === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : d + ' days ago';
}

function when(ms, allDay) {
  const d = new Date(ms), r = relDay(d);
  const day = r === 'today' ? 'Today' : r === 'tomorrow' ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
  return allDay ? day : `${day} ${fmtTime(d, P().clock24)}`;
}

export function md(src, sources = []) {
  const lines = esc(src || '').split('\n');
  let html = '', inList = false;
  const inline = t => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[(\d+)\]/g, (m, n) => {
    const s = sources.find(x => String(x.n) === n);
    return s ? `<sup><a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title)}">[${n}]</a></sup>` : `<sup>[${n}]</sup>`;
  });
  for (const raw of lines) {
    const l = raw.trim();
    if (/^#{1,4}\s/.test(l)) { if (inList) { html += '</ul>'; inList = false; } html += `<h3>${inline(l.replace(/^#+\s*/, ''))}</h3>`; }
    else if (/^[-*•]\s/.test(l)) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(l.replace(/^[-*•]\s*/, ''))}</li>`; }
    else if (!l) { if (inList) { html += '</ul>'; inList = false; } }
    else { if (inList) { html += '</ul>'; inList = false; } html += `<p>${inline(l)}</p>`; }
  }
  if (inList) html += '</ul>';
  return html;
}

export const views = {
  A: null, current: 'home', pc: null, media: null, home: null, diag: null, wol: null, net: null, speed: null, lastHome: 0,

  init(A) {
    this.A = A;
    $('#rail').innerHTML = VIEWS.map(([id, label, icon]) => `<button data-view="${id}" title="${label}">${I[icon]}<span>${label}</span></button>`).join('')
      + `<span class="spacer"></span><button data-view="settings" title="Settings">${I.gear}<span>Settings</span></button>`;
    $('#tabbar').innerHTML = PHONE_TABS.map(([id, label, icon]) => `<button data-view="${id}" class="${id === 'talk' ? 'talk' : ''}" aria-label="${label}">${I[icon]}${id === 'talk' ? '' : `<span>${label}</span>`}</button>`).join('');
    document.addEventListener('click', e => {
      const b = e.target.closest('#rail [data-view], #tabbar [data-view], [data-goto]');
      if (!b) return;
      const v = b.dataset.view || b.dataset.goto;
      if (v === 'settings') return this.A.openSettings();
      if (v === 'talk') { native.haptic(); return this.A.talk(); }
      if (v === 'more') return this.openMore();
      if (b.closest('#sheet')) ui.closeSheet();
      this.setView(v);
    });
    this.setView(store.dev.view && VIEWS.some(v => v[0] === store.dev.view) ? store.dev.view : 'home');
    setInterval(() => this.poll(), 5000);
  },

  setView(name) {
    this.current = name;
    document.body.dataset.view = name;
    $$('.view').forEach(v => v.classList.toggle('on', v.dataset.view === name));
    $$('#rail [data-view], #tabbar [data-view]').forEach(b => b.setAttribute('aria-current', String(b.dataset.view === name)));
    $('#viewTitle').textContent = (VIEWS.find(v => v[0] === name) || [, ''])[1];
    store.setDev('view', name);
    this.render(name);
    this.poll(true);
    if (name === 'home') ui.scroll();
    this.A.onView?.(name);
  },

  openMore() {
    const items = [['plans', 'Plans', 'calendar'], ['research', 'Research', 'flask'], ['brain', 'Learning', 'brain'], ['health', 'Health', 'heart'], ['system', 'System', 'chip'], ['settings', 'Settings', 'gear']];
    ui.openSheet('More', `<div class="power-grid">${items.map(([id, label, icon]) => `<button class="pbtn" data-goto="${id}">${I[icon]}${label}</button>`).join('')}</div>`);
  },

  // ------------------------------------------------ data
  async poll(now = false) {
    if (!this.A.booted() || !api.online) return;
    const v = this.current, t = Date.now();
    const jobs = [];
    if (['home', 'system', 'remote'].includes(v) && (now || document.visibilityState === 'visible')) {
      jobs.push(api.get('/api/pc/status?media=' + (v === 'system' ? 0 : 1) + (v === 'system' ? '&full=1' : ''), { timeout: 8000 }).then(pc => {
        this.pc = pc;
        if (pc.media !== undefined) this.media = { playing: pc.media, volume: pc.volume };
        this.renderComputer(); this.renderMedia(); this.renderTiles(); this.A.remote?.renderMedia?.();
        if (v === 'system') ui.renderSystem();
      }).catch(() => { }));
    }
    if ((v === 'home' || v === 'devices') && (now || t - this.lastHome > 9000)) {
      this.lastHome = t;
      jobs.push(api.get('/api/home' + (v === 'devices' && now ? '?refresh=1' : ''), { timeout: 20000 }).then(h => {
        this.home = h;
        this.renderHomeMini(); this.renderTiles(); if (v === 'devices') this.renderDevices();
      }).catch(() => { }));
    }
    if (v === 'home' && (now || t - (this.lastTransit || 0) > 60000)) {
      this.lastTransit = t;
      jobs.push(api.get('/api/transit', { timeout: 20000 }).then(d => { this.transit = d; this.renderTransit(); }).catch(() => { this.transit = this.transit || { error: true }; this.renderTransit(); }));
    }
    if (v === 'system') this.pollSystem(now);
    if (v === 'system' && now) {
      api.get('/api/diag', { timeout: 30000 }).then(d => { this.diag = d; this.renderDiag(); }).catch(() => { });
      api.get('/api/wol', { timeout: 30000 }).then(w => { this.wol = w; this.renderNetwork(); }).catch(() => { });
    }
    await Promise.all(jobs);
  },

  // ------------------------------------------------ rendering
  render(name = this.current) {
    if (name === 'home') { this.renderToday(); this.renderAgenda(); this.renderDeliveries(); this.renderTransit(); this.renderResearchMini(); this.renderComputer(); this.renderMedia(); this.renderHomeMini(); this.renderTiles(); }
    else if (name === 'devices') this.renderDevices();
    else if (name === 'research') this.renderResearch();
    else if (name === 'brain') { this.renderBrain(); api.online && api.get('/api/growth', { timeout: 15000 }).then(r => { this.growth = r; if (this.current === 'brain') this.renderBrain(); }).catch(() => { }); }
    else if (name === 'system') { this.renderDiag(); this.renderNetwork(); ui.renderSystem(); this.renderTelemetry(); this.renderProcs(); this.renderConsole(); }
    else if (name === 'remote') this.A.remote?.render();
    else if (name === 'plans') { ui.renderTasks(); ui.renderTimers(); ui.renderNotes(); }
    else if (name === 'health') ui.renderHealth();
  },
  renderAll() { this.render(this.current); if (this.current !== 'home') { this.renderToday(); this.renderAgenda(); } },

  renderToday() {
    const h = new Date().getHours(), name = P().name;
    const w = this.A.weather?.();
    const ms = Date.now(), end = new Date(); end.setHours(23, 59, 59, 999);
    const evs = store.d.events.filter(e => e.start >= ms - 3600e3 && e.start <= +end);
    const rems = store.d.reminders.filter(r => !r.done && r.at && r.at <= +end);
    const ready = (store.d.research || []).filter(r => r.status === 'done' && Date.now() - (r.finished || 0) < 86400e3).length;
    ui.fill('today', `
      <p class="hello">Good ${h < 5 ? 'evening' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}${name ? ', ' + esc(name) : ''}.</p>
      ${w ? `<div class="today-wx">${wxIcon(w.now.code, w.now.day)}<div><div class="t">${Math.round(w.now.temp)}°</div><div class="small muted">${esc(cap(w.now.text))} · ${Math.round(w.days[0].max)}° / ${Math.round(w.days[0].min)}°${w.days[0].rain >= 30 ? ' · rain ' + w.days[0].rain + '%' : ''}</div></div></div>` : ''}
      <div class="facts"><div><b>${evs.length}</b><span>Event${evs.length === 1 ? '' : 's'}</span></div><div><b>${rems.length}</b><span>Reminder${rems.length === 1 ? '' : 's'}</span></div><div><b>${ready}</b><span>Report${ready === 1 ? '' : 's'}</span></div></div>
      ${bdayLine()}
`);
  },

  renderAgenda() {
    const ms = Date.now();
    const items = [
      ...store.d.events.filter(e => e.start > ms - (e.allDay ? 86400e3 : 1800e3)).map(e => ({ t: e.start, text: e.title, allDay: e.allDay, kind: 'event' })),
      ...store.d.reminders.filter(r => !r.done && r.at).map(r => ({ t: r.at, text: r.text, kind: 'reminder' })),
      ...store.d.alarms.filter(a => a.on !== false && a.at > ms).map(a => ({ t: a.at, text: 'Alarm' + (a.label ? ': ' + a.label : ''), kind: 'alarm' })),
    ].sort((a, b) => a.t - b.t).slice(0, 6);
    ui.fill('agenda', items.length ? `<ul class="list agenda">${items.map(x => `<li><span class="when">${esc(when(x.t, x.allDay))}</span><span class="grow">${esc(x.text)}</span></li>`).join('')}</ul>`
      : '<p class="empty">Nothing coming up. Say "remind me…" to add something.</p>');
  },

  renderResearchMini() {
    const rs = sortJobs(store.d.research).slice(0, 3);
    ui.fill('research-mini', (rs.length ? rs.map(r => `<div class="rjob" style="padding:10px 12px;margin-bottom:8px"><div class="row between"><b style="font-weight:500;font-size:14px">${esc(cap(r.topic.replace(/^Latest news and developments: /, '')))}</b><span class="meta">${r.status === 'done' ? 'Ready' : r.status === 'failed' ? 'Failed' : (r.progress || 0) + '%'}</span></div>
      ${r.status === 'running' || r.status === 'queued' ? `<div class="bar"><i style="width:${r.progress || 2}%"></i></div><p class="small muted" style="margin:4px 0 0">${esc(r.stage || '')}</p>` : r.summary ? `<p class="small muted" style="margin:4px 0 0">${esc(r.summary.slice(0, 140))}${r.summary.length > 140 ? '…' : ''}</p>` : ''}</div>`).join('')
      : '<p class="empty">No reports yet. Say "research…" and I\'ll write one.</p>') + '<button class="btn sm" data-goto="research" style="margin-top:4px">Open research</button>');
  },

  renderComputer() {
    const s = this.pc;
    if (!api.online) { ui.fill('computer', `<p class="empty">Can't reach your PC.</p>${isHost ? '' : '<button class="btn sm" data-act="wake-pc" style="margin-top:8px">Turn on my PC</button>'}`); return; }
    if (!s) { ui.fill('computer', '<p class="empty">Checking…</p>'); return; }
    const g = s.gpu;
    core.setData({ cpu: s.cpu, ram: s.ram, gpu: g ? g.load : null });
    const pp = s.pending_power;
    ui.fill('computer', `
      <div class="gauges">${ringGauge(s.cpu, 'CPU')}${g ? ringGauge(g.load, 'GPU') : ringGauge(s.disk, 'Disk')}${ringGauge(s.ram, 'Memory')}${g ? ringGauge(g.temp, 'GPU °C', '°', 100, 83) : s.battery != null ? ringGauge(s.battery, 'Battery', '%', 100, 101) : ringGauge(null, 'GPU')}</div>
      ${pp ? `<div class="note" style="margin-top:12px">${esc(cap(pp.action.replace('_', ' ')))} in <span data-count-to="${Date.now() + pp.in_s * 1000}">${pp.in_s}</span> s <button class="btn sm danger" data-act="power" data-a="cancel" style="margin-left:6px">Cancel</button></div>` : ''}
      <div class="power-row">
        <button class="pbtn" data-act="power" data-a="sleep">${I.sleep}Sleep</button>
        <button class="pbtn" data-act="power" data-a="restart">${I.restart}Restart</button>
        <button class="pbtn warn" data-act="power" data-a="shutdown">${I.power}Shut down</button>
        <button class="pbtn" data-act="power" data-a="lock">${I.lock}Lock</button>
      </div>`);
  },

  renderMedia() {
    const m = this.media || {}, np = m.playing, vol = m.volume;
    if (!api.online) { ui.fill('media', '<p class="empty">PC offline.</p>'); return; }
    ui.fill('media', `
      ${np ? `<div class="np"><div class="art">${I.music}</div><div><div class="tt">${esc(np.title || 'Unknown')}</div><div class="ar">${esc([np.artist, np.app].filter(Boolean).join(' · '))}</div></div></div>`
        : `<div class="np"><div class="art">${I.music}</div><div><div class="tt">Nothing playing</div><div class="ar">Press play or ask for a song</div></div></div>`}
      <div class="transport">
        <button class="icon-btn" data-act="media" data-a="previous" aria-label="Previous">${I.prev}</button>
        <button class="icon-btn big" data-act="media" data-a="play_pause" aria-label="Play or pause">${np && np.playing ? I.pause : I.play}</button>
        <button class="icon-btn" data-act="media" data-a="next" aria-label="Next">${I.next}</button>
      </div>
      <div class="vol"><button class="x" data-act="media" data-a="mute" aria-label="Mute">${vol?.muted ? I.mute : I.vol}</button>
        <input type="range" min="0" max="100" value="${vol?.level ?? 50}" data-act="volume" aria-label="Volume"><span class="num">${vol?.level ?? '–'}</span></div>`);
  },

  renderHomeMini() {
    const devs = (this.home?.devices || []).filter(d => d.type !== 'scene');
    if (!api.online) { ui.fill('home-mini', '<p class="empty">PC offline.</p>'); return; }
    if (!devs.length) { ui.fill('home-mini', `<p class="empty">${this.home?.scanning ? 'Looking for smart devices…' : 'No smart devices found yet.'}</p><div class="row gap" style="margin-top:8px"><button class="btn sm" data-act="home-scan">Scan</button><button class="btn sm" data-goto="devices">Set up</button></div>`); return; }
    const anyOn = devs.some(d => d.on);
    ui.fill('home-mini', `<div class="dchips">${devs.slice(0, 10).map(d => `<button class="dchip${d.on ? ' on' : ''}${d.online === false ? ' off-line' : ''}" data-act="dev-toggle" data-id="${esc(d.id)}">${I[DEV_ICON[d.type] || 'bulb']}${esc(d.name)}</button>`).join('')}</div>
      <div class="row gap" style="margin-top:10px"><button class="btn sm" data-act="dev-all" data-a="${anyOn ? 'off' : 'on'}">${anyOn ? 'All off' : 'All on'}</button><button class="btn sm" data-goto="devices">All devices</button></div>`);
  },

  renderTiles() {
    const devs = (this.home?.devices || []).filter(d => d.type === 'light');
    const lightsOn = devs.some(d => d.on);
    const tiles = [
      `<button class="tile" data-say="brief me">${I.sparkle}Briefing</button>`,
      `<button class="tile" data-say="what's on my screen">${I.screen}My screen</button>`,
      `<button class="tile" data-act="media" data-a="play_pause">${I.music}${this.media?.playing?.playing ? 'Pause' : 'Play'}</button>`,
      devs.length ? `<button class="tile${lightsOn ? ' on' : ''}" data-act="dev-all" data-a="${lightsOn ? 'off' : 'on'}" data-kind="light">${I.bulb}Lights ${lightsOn ? 'off' : 'on'}</button>` : '',
      `<button class="tile" data-goto="remote">${I.mouse}Remote</button>`,
      isHost && !matchMedia('(max-width: 1099px)').matches ? '' : `<button class="tile" data-act="call-atlas">${I.phone}Call ATLAS</button>`,
    ];
    ui.fill('tiles', tiles.join(''));
  },

  renderDevices() {
    const h = this.home || {};
    const devs = h.devices || [];
    const rooms = {};
    for (const d of devs.filter(d => d.type !== 'scene')) (rooms[d.room || 'Other'] ||= []).push(d);
    const scenes = devs.filter(d => d.type === 'scene');
    ui.fill('devices', `
      <div class="view-head"><div><h2>Smart home</h2><p>${devs.length ? `${devs.filter(d => d.on).length} on · ${devs.filter(d => d.type !== 'scene').length} devices` : 'no devices · scan to discover'}</p></div>
        <div class="row gap wrap"><button class="btn sm" data-act="home-scan">${h.scanning ? 'Scanning…' : 'Scan network'}</button><button class="btn sm" data-act="home-connect">Connect a hub</button></div></div>
      ${scenes.length ? `<div class="room"><h3>Scenes</h3><div class="dchips">${scenes.map(s => `<button class="dchip" data-act="dev-scene" data-id="${esc(s.id)}">${I.scene}${esc(s.name)}${s.room ? ' · ' + esc(s.room) : ''}</button>`).join('')}</div></div>` : ''}
      <div class="rooms" style="margin-top:14px">${Object.entries(rooms).sort((a, b) => (a[0] === 'Other') - (b[0] === 'Other') || a[0].localeCompare(b[0])).map(([room, ds]) => `
        <div class="room"><h3>${esc(room)}</h3><div class="devgrid">${ds.map(d => `
          <button class="dev${d.on ? ' on' : ''}${d.online === false ? ' off-line' : ''}" data-act="dev-toggle" data-id="${esc(d.id)}">
            ${I[DEV_ICON[d.type] || 'bulb']}<span class="nm">${esc(d.name)}</span>
            <span class="st">${d.online === false ? 'Not responding' : d.on ? (d.brightness ? `On · ${d.brightness}%` : 'On') : 'Off'}</span>
            <span class="more icon-btn" style="width:34px;height:34px" data-act="dev-more" data-id="${esc(d.id)}" role="button" aria-label="Settings for ${esc(d.name)}">${I.more}</span>
          </button>`).join('')}</div></div>`).join('')}</div>
      ${!devs.length ? `<div class="note">I look for Philips Hue, WiZ, Shelly, TP-Link Kasa, Govee and Yeelight devices on your Wi-Fi.
        Hue needs a one-time pairing, Tapo plugs need your TP-Link login, and anything in Home Assistant can be added with a token. Tap "Connect a hub".</div>` : ''}`);
  },

  deviceSheet(id) {
    const d = (this.home?.devices || []).find(x => x.id === id);
    if (!d) return;
    const colors = [['red', '#ff3030'], ['orange', '#ff8a1a'], ['yellow', '#ffd21a'], ['green', '#22e07a'], ['cyan', '#1ae5ff'], ['blue', '#2f6bff'], ['purple', '#9a3dff'], ['pink', '#ff4fa3']];
    const whites = [['candle', '#ffb46b'], ['warm white', '#ffd29a'], ['neutral', '#fff1dc'], ['daylight', '#e8f1ff']];
    ui.openSheet(d.name, `
      ${d.caps?.includes('brightness') ? `<div class="field"><span>Brightness</span><input type="range" min="1" max="100" value="${d.brightness || 100}" data-act="dev-bright" data-id="${esc(id)}"></div>` : ''}
      ${d.caps?.includes('color') ? `<h3>Colour</h3><div class="colors">${colors.map(([n, c]) => `<button style="background:${c}" data-act="dev-color" data-id="${esc(id)}" data-v="${n}" aria-label="${n}"></button>`).join('')}</div>` : ''}
      ${d.caps?.includes('temp') || d.caps?.includes('color') ? `<h3>White</h3><div class="colors">${whites.map(([n, c]) => `<button style="background:${c}" data-act="dev-color" data-id="${esc(id)}" data-v="${n}" aria-label="${n}"></button>`).join('')}</div>` : ''}
      <h3>Name and room</h3>
      <div class="grid2"><label class="field"><span>Name</span><input id="devName" value="${esc(d.name)}"></label><label class="field"><span>Room</span><input id="devRoom" value="${esc(d.room || '')}" placeholder="e.g. Bedroom"></label></div>
      <div class="row gap wrap"><button class="btn primary" data-act="dev-save" data-id="${esc(id)}">Save</button><button class="btn danger" data-act="dev-forget" data-id="${esc(id)}">Forget device</button></div>
      <p class="small muted" style="margin-top:12px">${esc(d.kind)} · ${esc(d.addr || '')}</p>`);
  },

  connectSheet() {
    const h = this.home || {};
    ui.openSheet('Connect a hub', `
      <h3>Philips Hue</h3>
      <p class="muted">${h.hue?.paired ? 'Connected.' : 'Bridge button, then Pair (30 s).'}</p>
      <button class="btn${h.hue?.paired ? '' : ' primary'}" data-act="hue-pair">${h.hue?.paired ? 'Pair again' : 'Pair Hue bridge'}</button>
      <h3>Home Assistant</h3>
      
      <div class="grid2"><label class="field"><span>Address</span><input id="haUrl" value="${esc(h.ha?.url || '')}" placeholder="http://homeassistant.local:8123"></label>
      <label class="field"><span>Long-lived token</span><input id="haTok" type="password" placeholder="${h.ha?.connected ? 'Saved (paste to replace)' : 'Paste token'}"></label></div>
      <button class="btn" data-act="ha-save">Connect Home Assistant</button>
      <h3>TP-Link Tapo and newer Kasa</h3>
      
      <div class="grid2"><label class="field"><span>TP-Link email</span><input id="tpUser" value="${esc(h.tplink?.user || '')}" autocomplete="off"></label>
      <label class="field"><span>Password</span><input id="tpPass" type="password" autocomplete="off"></label></div>
      <button class="btn" data-act="tp-save">Save and scan</button>
      `);
  },

  renderResearch() {
    const rs = sortJobs(store.d.research), watch = store.d.watch || [];
    ui.fill('research', `
      <div class="view-head"><div><h2>Research</h2><p>${rs.filter(r => r.status === 'done').length} reports · ${rs.filter(r => r.status === 'running').length} running · ${(store.d.watch || []).length} followed</p></div></div>
      <form class="row gap wrap" data-form-act="research"><input class="inp" id="rTopic" placeholder="What should I research?" style="flex:1;min-width:220px">
        <select class="inp" id="rDepth" style="width:auto"><option value="quick">Quick</option><option value="standard" selected>Standard</option><option value="deep">Deep</option></select>
        <button class="btn primary">Start</button></form>
      <div class="sub" style="margin-top:18px">Topics I follow every day</div>
      <div class="dchips">${watch.map(w => `<span class="dchip on">${esc(w.topic)}<button class="x" data-act="unwatch" data-id="${esc(w.id)}" aria-label="Stop following">${I.close}</button></span>`).join('') || '<span class="empty">None followed.</span>'}</div>
      <form class="row gap" data-form-act="watch" style="margin-top:8px"><input class="inp" id="wTopic" placeholder="Follow a topic, e.g. Formula 1 or AI news" style="flex:1"><button class="btn">Follow</button></form>
      <div class="sub" style="margin-top:18px">Reports</div>
      ${rs.length ? rs.map(r => `<div class="rjob"><div class="row between gap"><h4>${esc(cap(r.topic.replace(/^Latest news and developments: /, '')))}</h4><button class="x" data-act="research-del" data-id="${esc(r.id)}" aria-label="Delete">${I.close}</button></div>
        <div class="meta">${r.origin === 'daily' ? 'Daily topic · ' : ''}${esc(when(r.finished || r.created))}${r.sources ? ` · ${r.sources} sources` : ''}</div>
        ${r.status === 'done' ? `<p>${esc(r.summary || '')}</p><div class="row gap" style="margin-top:10px"><button class="btn sm primary" data-act="research-open" data-id="${esc(r.id)}">Read report</button><button class="btn sm" data-act="research-read" data-id="${esc(r.id)}">Read it to me</button></div>`
          : r.status === 'failed' ? `<p>Couldn't finish: ${esc(r.error || r.stage || '')}</p>`
          : `<div class="bar"><i style="width:${r.progress || 2}%"></i></div><p>${esc(r.stage || 'Waiting')}</p>`}</div>`).join('') : '<p class="empty">No reports yet.</p>'}`);
  },

  async openReport(id) {
    try {
      const r = await api.get('/api/research/' + encodeURIComponent(id));
      ui.openSheet(cap(r.topic.replace(/^Latest news and developments: /, '')), `<div class="note">${esc(r.summary || '')}</div><div class="report">${md(r.report, r.sources)}</div>
        <h3>Sources</h3><ol class="sources">${(r.sources || []).map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ol>`);
    } catch { ui.toast("Couldn't open that report"); }
  },

  renderBrain() {
    const mem = [...(store.d.memory || [])].reverse(), diary = store.d.diary || [], routines = store.d.routines || [];
    const g = store.d.growth || {}, st = g.stats || {}, lessons = [...(store.d.lessons || [])].reverse();
    const shortcuts = [...(store.d.shortcuts || [])].sort((a, b) => (b.uses || 0) - (a.uses || 0)), props = store.d.proposals || [];
    const reroute = store.d.reroute || [], tl = g.timeline || [], info = this.growth || {};
    const faster = st.speed && st.speed_before ? Math.round((1 - st.speed / st.speed_before) * 100) : null;
    const tile = (n, label, sub = '') => `<div><b>${n ?? '–'}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const TL_ICON = { lesson: 'sparkle', shortcut: 'bolt', fact: 'brain', idea: 'sparkle', routine: 'play', curious: 'search', fix: 'refresh', review: 'file' };
    const kn = info.knowledge;
    ui.fill('brain', `
      <div class="view-head"><div><h2>Learning</h2><p>${st.answered ?? 0} requests · ${st.instant ?? 0} instant · ${st.corrections ?? 0} corrections · since ${st.since ? new Date(st.since).toLocaleDateString('en-GB') : 'today'}</p></div>
        <div class="row gap"><button class="btn sm" data-act="growth-review">Run self-review</button></div></div>
      <section class="panel" data-title="Growth">
        <div class="gstats">
          ${tile(st.days, st.days === 1 ? 'Day together' : 'Days together')}
          ${tile(st.facts, 'Things I know about you')}
          ${tile(st.lessons, st.lessons === 1 ? 'Lesson learned' : 'Lessons learned')}
          ${tile(st.shortcuts, st.shortcuts === 1 ? 'Shortcut' : 'Shortcuts', st.instant ? `${st.instant} instant ${st.instant === 1 ? 'reply' : 'replies'}` : '')}
          ${tile(st.knowledge, 'Memories', kn ? (kn.semantic ? 'searchable by meaning' : 'searchable by keyword') : '')}
          ${tile(st.speed != null ? st.speed + ' s' : null, 'To start answering', faster != null && Math.abs(faster) >= 5 ? (faster > 0 ? `${faster}% faster than last week` : `${-faster}% slower than last week`) : '')}
        </div>
        ${st.verdict ? `<p class="verdict"><b>Latest self-review:</b> ${esc(st.verdict)}</p>` : ''}
        ${g.review ? `<div class="review"><div class="d">Weekly review · ${esc(new Date(g.review.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))}</div><p>${esc(g.review.text)}</p></div>` : ''}
      </section>
      ${props.length ? `<section class="panel" data-title="Ideas for you">${props.map(p => `<div class="idea"><p>${esc(p.text)}</p><div class="row gap"><button class="btn sm primary" data-act="proposal" data-a="yes" data-id="${esc(p.id)}">Yes please</button><button class="btn sm" data-act="proposal" data-a="no" data-id="${esc(p.id)}">Not now</button></div></div>`).join('')}</section>` : ''}
      <div class="cols2">
        <div class="stack">
          <section class="panel" data-title="Lessons I've learned">
            ${lessons.length ? `<ul class="list">${lessons.map(l => `<li><span class="grow">${esc(l.text)}<small class="why">${esc(l.source === 'you' ? 'You taught me' : l.why || 'From my review')}</small></span><button class="x" data-act="growth-forget" data-kind="lesson" data-id="${esc(l.id)}" aria-label="Forget this lesson">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">None learned.</p>'}
            <form class="row gap" data-form-act="lesson" style="margin-top:8px"><input class="inp" id="lessonIn" placeholder="add rule…"><button class="icon-btn" aria-label="Add">${I.plus}</button></form>
          </section>
          <section class="panel" data-title="Shortcuts">
            ${shortcuts.length ? `<ul class="list">${shortcuts.map(x => `<li><span class="grow">"${esc(x.text)}"<small class="why">${x.uses ? `Used ${x.uses} time${x.uses === 1 ? '' : 's'} · ` : ''}${esc(x.calls.map(c => c.name.replace(/_/g, ' ')).join(', '))}</small></span><button class="x" data-act="growth-forget" data-kind="shortcut" data-id="${esc(x.id)}" aria-label="Forget this shortcut">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">None learned.</p>'}
          </section>
          <section class="panel" data-title="About you">
            ${mem.length ? `<ul class="list">${mem.map(m => `<li><span class="grow">${esc(m.text)}${m.source === 'auto' ? '<span class="tag-s auto">learned</span>' : ''}</span><button class="x" data-act="del" data-kind="memory" data-id="${esc(m.id)}" aria-label="Forget">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">No facts stored.</p>'}
            <form class="row gap" data-form="memory" style="margin-top:8px"><input class="inp" placeholder="add fact…"><button class="icon-btn" aria-label="Add">${I.plus}</button></form>
          </section>
        </div>
        <div class="stack">
          <section class="panel" data-title="Recently learned">
            ${tl.length ? `<ul class="tl">${tl.slice(0, 14).map(x => `<li>${I[TL_ICON[x.kind] || 'sparkle']}<div><p>${esc(x.text)}</p><time>${esc(ago(x.t))}</time></div></li>`).join('')}</ul>` : '<p class="empty">Nothing yet.</p>'}
            ${info.curious?.length ? `<p class="small muted" style="margin-top:10px">Looking into tonight: ${esc(info.curious.slice(-3).join(' · '))}</p>` : ''}
          </section>
          <section class="panel" data-title="Diary">
            ${diary.length ? diary.slice(0, 5).map(d => `<div class="diary"><div class="d">${esc(new Date(d.day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</div><p>${esc(d.text)}</p>
              ${d.followups?.length ? `<p class="small muted">To follow up: ${esc(d.followups.join(' · '))}</p>` : ''}</div>`).join('') : '<p class="empty">Written nightly.</p>'}
          </section>
          <section class="panel" data-title="Routines">
            ${routines.map(r => `<div class="routine"><div class="row between"><b style="font-weight:500">${esc(cap(String(r.trigger || '').split(',')[0]))}</b><span class="row gap"><button class="btn sm" data-act="routine-run" data-id="${esc(r.id)}">Run</button><button class="x" data-act="del" data-kind="routines" data-id="${esc(r.id)}" aria-label="Delete">${I.close}</button></span></div>
              <p class="small muted" style="margin:4px 0 0">${esc((r.steps || []).join(' → '))}</p></div>`).join('') || '<p class="empty">No routines.</p>'}
            
          </section>
          ${reroute.length ? `<section class="panel" data-title="Thinking harder about"><p class="small muted" style="margin:0 0 6px">Rerouted to the AI</p><ul class="list">${reroute.map(r => `<li><span class="grow">"${esc(r.text)}"</span><button class="x" data-act="growth-forget" data-kind="reroute" data-id="${esc(r.id)}" aria-label="Remove">${I.close}</button></li>`).join('')}</ul></section>` : ''}
        </div>
      </div>`);
  },

  // ---------------------------------------------------------------- parcels on their way (4.8, from your email)
  renderDeliveries() {
    const p = $('#dvPanel'); if (!p) return;
    const today = dayKey();
    const its = (store.d.deliveries?.items || []).filter(x => !x.eta || x.eta >= today).sort((a, b) => (a.eta || '9').localeCompare(b.eta || '9'));
    p.hidden = !its.length;
    const day = x => x.status === 'delivered' ? 'Delivered' : x.eta === today ? 'Today' : x.eta ? new Date(x.eta + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) : cap(x.status || 'On its way');
    ui.fill('deliveries', `<ul class="list agenda">${its.slice(0, 5).map(x => `<li><span class="when">${esc(day(x))}</span><span class="grow">${esc(x.what || x.from)}${x.window || (x.from && x.from !== x.what) ? `<br><span class="meta">${esc([x.from !== x.what ? x.from : '', x.window].filter(Boolean).join(', '))}</span>` : ''}</span></li>`).join('')}</ul>`);
  },

  // ---------------------------------------------------------------- transit near home
  renderTransit() {
    const d = this.transit;
    if (!d) return ui.fill('transit', '<p class="empty">Checking buses near you…</p>');
    if (d.error) return ui.fill('transit', '<p class="empty">Can\'t reach TfL right now.</p>');
    const arr = (d.arrivals || []).slice(0, 5), st = d.status || [];
    const bad = st.filter(x => !x.good), se = st.find(x => /southeastern/.test(x.id || ''));
    ui.fill('transit', `${arr.length ? arr.map(a => `<div class="bus"><span class="rt">${esc(a.line)}</span><span class="to">${esc(a.to)}<small>${esc(a.stop)}${a.letter ? ' · ' + esc(a.letter) : ''}</small></span><span class="m">${a.mins ? a.mins + '<small>min</small>' : 'due'}</span></div>`).join('') : '<p class="empty">No buses due.</p>'}
      <div class="lines">${se ? `<span class="${se.good ? 'ok' : 'bad'}">Southeastern ${esc(se.good ? 'good' : se.status.toLowerCase())}</span>` : ''}${bad.filter(x => x !== se).slice(0, 3).map(x => `<span class="bad" title="${esc(x.reason)}">${esc(x.name)} ${esc(x.status.toLowerCase())}</span>`).join('')}${st.length && !bad.length ? '<span class="ok">TfL good service</span>' : ''}</div>`);
  },

  // ---------------------------------------------------------------- system: telemetry, processes, console
  pollSystem(now) {
    const t = Date.now();
    if (now || t - (this.lastTele || 0) > 1900) {
      this.lastTele = t;
      const since = this.tele?.samples?.at(-1)?.t || 0;
      api.get('/api/telemetry?since=' + since, { timeout: 6000 }).then(d => {
        const prev = this.tele?.samples || [];
        this.tele = { static: d.static, samples: [...prev, ...d.samples].slice(-300) };
        this.renderTelemetry();
      }).catch(() => { });
    }
    if (now || t - (this.lastProcs || 0) > 3900) {
      this.lastProcs = t;
      api.get('/api/procs?sort=' + (this.procSort || 'cpu'), { timeout: 8000 }).then(d => { this.procs = d.procs; this.renderProcs(); }).catch(() => { });
    }
    if (now || t - (this.lastLogs || 0) > 1900) {
      this.lastLogs = t;
      api.get('/api/logs?since=' + (this.logN || 0), { timeout: 6000 }).then(d => {
        if (!d.lines?.length) return;
        this.logN = d.lines.at(-1).n;
        this.termLines = [...(this.termLines || []), ...d.lines.map(l => ({ kind: 'lg', t: l.t, text: l.line }))].slice(-400);
        this.renderTermOut();
      }).catch(() => { });
    }
  },

  renderTelemetry() {
    const d = this.tele;
    if (!d) return ui.fill('telemetry', '<p class="empty">Measuring…</p>');
    const S = d.samples || [], last = S.at(-1) || {}, st = d.static || {};
    const cells = [
      ['cpu', 'CPU', last.cpu, '%', 100, st.cpu || ''],
      ['gpu', 'GPU', last.gpu, '%', 100, st.gpu ? `${st.gpu.name}${last.temp != null ? ` · ${last.temp}°C` : ''}${last.watts != null ? ` · ${last.watts} W` : ''}${last.clock ? ` · ${last.clock} MHz` : ''}` : 'no NVIDIA telemetry'],
      ['vram', 'VRAM', last.vram, 'GB', st.gpu?.vram_gb || 24, st.gpu ? `of ${st.gpu.vram_gb} GB${last.fan != null ? ` · fan ${last.fan}%` : ''}` : ''],
      ['ram', 'RAM', last.ram, '%', 100, `${last.ram_gb ?? '–'} of ${st.ram_gb ?? '–'} GB`],
      ['net', 'NET', last.rx != null ? (last.rx + last.tx) / 1024 : null, 'MB/s', null, `↓ ${fmtRate(last.rx)} · ↑ ${fmtRate(last.tx)}`],
      ['lat', 'PING', last.lat, 'ms', null, `1.1.1.1 · disk r ${nf1(last.dr)} w ${nf1(last.dw)} MB/s`],
    ];
    const up = st.uptime_s ? `${Math.floor(st.uptime_s / 86400)}d ${Math.floor(st.uptime_s % 86400 / 3600)}h ${Math.floor(st.uptime_s % 3600 / 60)}m` : '–';
    if (!document.querySelector('[data-panel="telemetry"] .tgrid')) {
      ui.fill('telemetry', `<div class="tgrid">${cells.map(c => `<div class="tcell" data-k="${c[0]}"><div class="h"><span>${c[1]}</span><b></b></div><canvas></canvas><div class="s"></div></div>`).join('')}</div><p class="hostline"></p>`);
    }
    for (const [k, , v, unit, max, sub] of cells) {
      const cell = document.querySelector(`[data-panel="telemetry"] .tcell[data-k="${k}"]`); if (!cell) continue;
      cell.querySelector('b').innerHTML = v == null ? '–' : `${unit === 'MB/s' ? nf1(v) : Math.round(v * (unit === 'GB' ? 10 : 1)) / (unit === 'GB' ? 10 : 1)}<small>${unit}</small>`;
      cell.querySelector('.s').textContent = sub;
      const vals = S.map(x => k === 'net' ? (x.rx != null ? (x.rx + x.tx) / 1024 : null) : x[k]);
      spark(cell.querySelector('canvas'), vals, max);
    }
    const hl = document.querySelector('[data-panel="telemetry"] .hostline');
    if (hl) hl.textContent = `${st.host || ''} · ${st.os || ''} · ${st.cores || '?'}c/${st.threads || '?'}t · up ${up} · ${S.length} samples / 2 s`;
  },

  renderProcs() {
    const ps = this.procs;
    if (!ps) return ui.fill('procs', '<p class="empty">Scanning…</p>');
    const sort = this.procSort || 'cpu';
    const max = Math.max(1, ...ps.map(p => p.cpu));
    ui.fill('procs', `<table class="ptable"><thead><tr><th data-act="proc-sort" data-sort="name"${sort === 'name' ? ' aria-sort="ascending"' : ''}>Process</th><th class="r" data-act="proc-sort" data-sort="cpu"${sort === 'cpu' ? ' aria-sort="descending"' : ''}>CPU</th><th class="r" data-act="proc-sort" data-sort="mem"${sort === 'mem' ? ' aria-sort="descending"' : ''}>Mem</th><th></th></tr></thead><tbody>
      ${ps.slice(0, 28).map(p => `<tr><td class="n" title="${esc(p.pids.join(', '))}">${esc(p.name)}${p.count > 1 ? ` <span class="muted">×${p.count}</span>` : ''}</td><td class="r"><span class="cpu-bar"><i style="width:${Math.min(100, p.cpu / max * 100)}%"></i></span>${p.cpu.toFixed(1)}</td><td class="r">${p.mem_mb >= 1024 ? (p.mem_mb / 1024).toFixed(1) + ' G' : p.mem_mb + ' M'}</td><td class="r">${p.protected ? '' : `<button class="kill" data-act="proc-kill" data-name="${esc(p.name)}" data-pids="${esc(p.pids.join(','))}">END</button>`}</td></tr>`).join('')}</tbody></table>`);
  },

  renderConsole() {
    if (!document.querySelector('[data-panel="console"] .term')) {
      const local = !!api.info?.local;
      ui.fill('console', `<div class="row between" style="margin:-4px 0 8px"><div class="seg sm" role="group"><button data-act="term-filter" data-f="all" aria-pressed="${(this.termFilter || 'all') === 'all'}">All</button><button data-act="term-filter" data-f="log" aria-pressed="${this.termFilter === 'log'}">Log</button><button data-act="term-filter" data-f="shell" aria-pressed="${this.termFilter === 'shell'}">Shell</button></div><button class="btn sm" data-act="term-clear">Clear</button></div>
        <div class="term" id="termOut"></div>
        ${local ? `<form class="termin" data-form-act="term"><span id="termCwd">PS ${esc(this.termCwd || '~')}&gt;</span><input id="termIn" autocomplete="off" spellcheck="false" placeholder="PowerShell command"></form>` : '<p class="small muted" style="margin:6px 0 0">Shell: PC only</p>'}`);
    }
    this.renderTermOut();
  },

  renderTermOut() {
    const out = document.getElementById('termOut'); if (!out) return;
    const f = this.termFilter || 'all';
    const lines = (this.termLines || []).filter(l => f === 'all' || (f === 'log' ? l.kind === 'lg' : l.kind !== 'lg'));
    const stick = out.scrollTop + out.clientHeight >= out.scrollHeight - 30;
    out.innerHTML = lines.map(l => l.kind === 'lg' ? `<div class="lg"><b>${new Date(l.t * 1000).toTimeString().slice(0, 8)}</b> ${esc(l.text)}</div>` : `<div class="${l.kind}">${esc(l.text)}</div>`).join('');
    if (stick) out.scrollTop = out.scrollHeight;
  },

  renderDiag() {
    const d = this.diag;
    if (!api.online) { ui.fill('diag', '<p class="empty">Connect to your PC to run diagnostics.</p>'); return; }
    if (!d) { ui.fill('diag', '<p class="empty">Checking…</p>'); return; }
    ui.fill('diag', `<p style="margin:0 0 6px;font-size:16px">${esc(d.summary)}</p>
      <div>${d.checks.map(c => `<div class="check-row"><i class="d ${c.status}"></i><div><b>${esc(c.name)}</b><span>${esc(c.detail)}</span></div>
        ${c.fix ? `<button class="btn sm" data-act="diag-fix" data-id="${esc(c.fix)}">${esc(c.fix_label || 'Fix')}</button>` : '<span></span>'}</div>`).join('')}</div>
      <div class="row gap wrap" style="margin-top:12px"><button class="btn sm primary" data-act="diag-full">Run full check</button><button class="btn sm" data-say="run a diagnostic">Ask ATLAS</button></div>`);
  },

  renderNetwork() {
    const w = this.wol, n = this.net, sp = this.speed;
    ui.fill('network', `
      <div class="sub">Turn on from your phone</div>
      ${w ? (w.checks?.length ? w.checks.map(c => `<div class="check-row"><i class="d ${c.ok ? 'ok' : 'warn'}"></i><div><span style="color:var(--ink)">${esc(c.text)}</span></div><span></span></div>`).join('')
          + (w.ready ? '' : `<button class="btn sm" data-act="wol-fix" style="margin-top:8px">Fix the Windows settings</button>`)
        : `<p class="empty">Wake-on-LAN setup checks run on Windows.</p>`) + (w.adapters?.[0] ? `<p class="small muted">Address for wake-up apps: <b class="num" style="color:var(--ink)">${esc(w.adapters[0].mac)}</b> · broadcast ${esc(w.adapters[0].broadcast)}</p>` : '') : '<p class="empty">Checking…</p>'}
      <div class="sub">Internet speed</div>
      ${sp ? `<div class="speedo"><div><b>${nf1(sp.download_mbps)}</b><span>Down Mbps</span></div><div><b>${nf1(sp.upload_mbps)}</b><span>Up Mbps</span></div><div><b>${sp.ping_ms ?? '–'}</b><span>Ping ms</span></div></div>` : ''}
      <button class="btn sm" data-act="speedtest" style="margin-top:8px">${sp?.running ? 'Testing…' : 'Run a speed test'}</button>
      <div class="sub">On your Wi-Fi</div>
      ${n ? `<ul class="list">${n.map(d => `<li><span class="grow">${esc(d.name || 'Unknown device')}${d.me ? ' <span class="tag-s">this PC</span>' : d.router ? ' <span class="tag-s">router</span>' : ''}</span><span class="meta">${esc(d.ip)}</span></li>`).join('')}</ul>` : ''}
      <button class="btn sm" data-act="netscan" style="margin-top:8px">${n === undefined ? 'Scanning…' : 'Who\'s on my Wi-Fi?'}</button>`);
  },
};

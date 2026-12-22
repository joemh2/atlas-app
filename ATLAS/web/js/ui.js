// Draws the conversation, panels, cards and dialogs.
import { $, $$, esc, fmtTime, fmtClockLeft, dayKey, addDays, fmtNum, fmtDur, relDay, cap as capU } from './util.js';
import { qrSvg } from './qr.js';
import { I, wxIcon } from './icons.js';
import { store } from './store.js';
import { api, isHost } from './api.js';

const nf = n => Math.round(n).toLocaleString('en-GB');

export const ui = {
  state: { timers: () => [], stopwatch: () => null, pc: () => null, battery: () => null, camOn: () => false },
  log: null,
  toastTimer: 0,

  goHome: null,
  capTimer: 0,

  init() {
    this.log = $('#log');
    $('#handsBtn').innerHTML = I.ear;
    $('#setBtn').innerHTML = I.gear;
    $('#camBtn').innerHTML = I.plus;
    $('#micBtn').innerHTML = I.mic;
    $('#sendBtn').innerHTML = I.send;
    $('#sheetClose').innerHTML = I.close;
  },

  // older code asks for the chat tab; the conversation now lives on the Home view
  setTab(name) { if (name === 'log') this.goHome?.(); },

  // On other views, the reply shows as a caption above the bottom bar.
  liveCaption(text, final = false) {
    const el = $('#liveCap');
    if (!el) return;
    clearTimeout(this.capTimer);
    if (!text) { el.hidden = true; return; }
    el.innerHTML = `<b>${esc(store.d.profile.assistant || 'ATLAS')}</b>`;
    el.appendChild(document.createTextNode(text.length > 320 ? '…' + text.slice(-320) : text));
    el.title = 'Open the conversation';
    el.onclick = () => { el.hidden = true; this.goHome?.(); };
    el.hidden = false;
    if (final) this.capTimer = setTimeout(() => { el.hidden = true; }, Math.min(14000, 4000 + text.length * 45));
  },

  // ------------------------------------------------ conversation
  scroll() { requestAnimationFrame(() => { this.log.scrollTop = this.log.scrollHeight; }); },
  addMe(text) {
    const el = document.createElement('div');
    el.className = 'msg me';
    el.innerHTML = '<div class="txt"></div>';
    el.firstChild.textContent = text;
    this.append(el);
    return el;
  },
  addAi(text = '', opts = {}) {
    const el = document.createElement('div');
    el.className = 'msg ai' + (opts.typing ? ' typing' : '');
    el.innerHTML = `<div class="who">${esc(store.d.profile.assistant || 'ATLAS')}<time>${esc(fmtTime(new Date(), store.d.profile.clock24))}</time></div><div class="txt"></div>`;
    el.querySelector('.txt').textContent = text;
    if (opts.card) el.insertAdjacentHTML('beforeend', this.cardHtml(opts.card));
    this.append(el);
    if (text && !opts.typing && document.body.dataset.view !== 'home') this.liveCaption(opts.card ? text + ' (tap to see more)' : text, true);
    const self = this;
    return {
      el,
      set(t) { el.querySelector('.txt').textContent = t; self.scroll(); },
      status(t) { const x = el.querySelector('.txt'); if (!x.textContent || x.dataset.st) { x.textContent = t; x.dataset.st = '1'; } },
      card(c) { if (c) { el.insertAdjacentHTML('beforeend', self.cardHtml(c)); self.scroll(); } },
      done() { el.classList.remove('typing'); },
    };
  },
  append(el) {
    this.log.appendChild(el);
    while (this.log.children.length > 80) this.log.firstChild.remove();
    this.scroll();
  },

  cardHtml(c) {
    if (!c) return '';
    const t = c.type;
    if (t === 'weather') return this.weatherCard(c);
    if (t === 'food') {
      const rows = c.items.map(i => `<li><span class="grow">${esc(i.desc)}</span><span class="meta">${nf(i.kcal)} kcal${i.protein ? ' · ' + fmtNum(i.protein, 1) + ' g protein' : ''}</span></li>`).join('');
      const tot = c.items.reduce((s, i) => s + i.kcal, 0);
      return `<div class="card">${c.photo ? `<img src="${esc(c.photo)}" alt="Your photo" style="max-height:220px;margin-bottom:10px">` : ''}<ul class="list">${rows}</ul>
        <p class="small" style="margin-top:8px">${c.items.length > 1 ? `Together about ${nf(tot)} kcal. ` : ''}${c.today != null ? `Today: ${nf(c.today)} of ${nf(store.d.goals.kcal)} kcal.` : ''}${c.estimate ? ' Estimates.' : ''}</p>
        ${c.pending ? `<div class="row gap"><button class="btn primary sm" data-say="save it">Log it</button><button class="btn sm" data-say="no">Don't log</button></div>` : ''}</div>`;
    }
    if (t === 'list') return `<div class="card">${c.title ? `<h4>${esc(c.title)}</h4>` : ''}${c.items.length ? `<ul class="list">${c.items.map(x => `<li><span class="grow">${esc(x)}</span></li>`).join('')}</ul>` : `<p>${esc(c.empty || 'Nothing here.')}</p>`}</div>`;
    if (t === 'links') return `<div class="card">${c.title ? `<h4>${esc(c.title)}</h4>` : ''}<ul class="list links">${c.items.map(x => `<li><a class="grow" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a></li>`).join('')}</ul></div>`;
    if (t === 'wiki') return `<div class="card"><h4>${esc(c.title)}</h4><p>${esc(c.extract)}</p><div class="row gap"><a class="btn sm" href="${esc(c.url)}" target="_blank" rel="noopener">Read on Wikipedia</a></div></div>`;
    if (t === 'image') return `<div class="card"><img src="${esc(c.src)}" alt="${esc(c.caption || 'Image')}" style="max-height:260px">${c.caption ? `<p class="small" style="margin-top:6px">${esc(c.caption)}</p>` : ''}</div>`;
    if (t === 'link') return `<div class="card"><div class="row gap wrap" style="margin:0"><a class="btn primary" href="${esc(c.url)}" target="${/^https?:/.test(c.url) ? '_blank' : '_self'}" rel="noopener">${esc(c.label || 'Open')}</a>${c.note ? `<span class="small muted">${esc(c.note)}</span>` : ''}</div></div>`;
    if (t === 'actions') return `<div class="card"><div class="row gap wrap" style="margin:0">${c.buttons.map(b => `<button class="btn sm${b.primary ? ' primary' : ''}" data-say="${esc(b.say)}">${esc(b.label)}</button>`).join('')}</div></div>`;
    if (t === 'kv') return `<div class="card">${c.title ? `<h4>${esc(c.title)}</h4>` : ''}<dl class="kv">${c.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`;
    if (t === 'help') return this.helpCard();
    if (t === 'html') return `<div class="card">${c.html}</div>`;
    return this.cardHtml2(c);
  },

  cardHtml2(c) {
    const t = c.type, host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const pct = v => v == null ? '' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(2)}%</span>`;
    if (t === 'transit') {
      const d = c.data || {};
      return `<div class="card">${(d.arrivals || []).slice(0, 6).map(a => `<div class="bus"><span class="rt">${esc(a.line)}</span><span class="to">${esc(a.to)}<small>${esc(a.stop)}</small></span><span class="m">${a.mins ? a.mins + '<small>min</small>' : 'due'}</span></div>`).join('') || '<p class="empty">No buses due.</p>'}</div>`;
    }
    if (t === 'search') return `<div class="card"><h4>Web: ${esc(c.query)}</h4><ul class="list results">${c.items.slice(0, 5).map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a> <span class="src">${esc(host(x.url))}</span><p>${esc(x.snippet || '')}</p></li>`).join('')}</ul></div>`;
    if (t === 'files') return `<div class="card"><h4>${esc(c.title || 'Files')}</h4>${c.items.length ? `<ul class="list">${c.items.map(f => `<li><span class="grow">${esc(f.name)}<br><span class="meta">${esc(f.folder || '')}</span></span><button class="btn sm" data-act="pc-open-file" data-path="${esc(f.path)}">Open</button></li>`).join('')}</ul>` : '<p>No matches.</p>'}</div>`;
    if (t === 'system') { const s = c.stats || {}, g = s.gpu; return `<div class="card"><h4>${esc(s.host || 'Your PC')}</h4><dl class="kv"><dt>Processor</dt><dd>${Math.round(s.cpu ?? 0)}%</dd><dt>Memory</dt><dd>${Math.round(s.ram ?? 0)}% of ${s.ram_total_gb ?? '?'} GB</dd>${g ? `<dt>Graphics</dt><dd>${esc(g.name)} · ${Math.round(g.load ?? 0)}% · ${Math.round(g.temp ?? 0)}°C</dd>` : ''}<dt>Storage</dt><dd>${s.disk_free_gb ?? '?'} GB free</dd>${s.uptime_s ? `<dt>On for</dt><dd>${esc(fmtDur(s.uptime_s, true))}</dd>` : ''}${s.ai?.speed?.tokens_per_s ? `<dt>AI speed</dt><dd>${Math.round(s.ai.speed.tokens_per_s)} tokens/s</dd>` : ''}</dl></div>`; }
    if (t === 'media') return `<div class="card"><h4>${esc(c.title || 'Playing')}</h4><p>${esc([c.artist, c.app].filter(Boolean).join(' · '))}</p></div>`;
    if (t === 'power') { const left = Math.max(0, Math.round(((c.t || Date.now()) + (c.in || 10) * 1000 - Date.now()) / 1000)); return `<div class="card power-card"><span class="count" data-count-to="${(c.t || Date.now()) + (c.in || 10) * 1000}">${left}</span><div><h4>${esc(cap(String(c.action).replace('_', ' ')))} coming up</h4><p>Changed your mind?</p><div class="row gap"><button class="btn sm danger" data-act="power" data-a="cancel">Cancel</button></div></div></div>`; }
    if (t === 'research') return `<div class="card"><h4>Research: ${esc(c.topic)}</h4><p>I'll work on this in the background and tell you when it's ready.</p><div class="row gap"><button class="btn sm" data-goto="research">Follow progress</button></div></div>`;
    if (t === 'diagnostics') { const r = c.report || {}; return `<div class="card"><h4>Self-diagnostic</h4><p>${esc(r.summary || '')}</p><div style="margin-top:6px">${(r.checks || []).filter(x => x.status !== 'ok' && x.status !== 'info').slice(0, 12).map(x => `<div class="check-row"><i class="d ${x.status}"></i><div><b>${esc(x.name)}</b><span>${esc(x.detail)}</span></div>${x.fix ? `<button class="btn sm" data-act="diag-fix" data-id="${esc(x.fix)}">${esc(x.fix_label || 'Fix')}</button>` : '<span></span>'}</div>`).join('')}</div>${(ok => ok.length ? `<p class="small muted">✓ Working: ${esc(ok.map(x => x.name).join(', '))}</p>` : '')((r.checks || []).filter(x => x.status === 'ok'))}${(no => no.length ? `<p class="small muted">Not set up or idle: ${esc(no.map(x => x.name).join(', '))}</p>` : '')((r.checks || []).filter(x => x.status === 'info'))}<div class="row gap"><button class="btn sm" data-goto="system">See everything</button></div></div>`; }
    if (t === 'briefing') return `<div class="card brief">${(c.sections || []).map(sec => `<h5>${esc(sec.title)}</h5>${(sec.lines || []).map((l, i) => sec.links?.[i] ? `<p><a href="${esc(sec.links[i])}" target="_blank" rel="noopener">${esc(l)}</a></p>` : `<p>${esc(l)}</p>`).join('')}`).join('')}</div>`;
    if (t === 'scores') return `<div class="card"><h4>${esc(c.title)}</h4>${(c.events || []).slice(0, 10).map(e => `<div class="match${e.state === 'in' ? ' live' : ''}"><span class="h">${esc(e.home)}</span><span class="sc">${e.state === 'pre' ? 'v' : `${esc(e.home_score)} - ${esc(e.away_score)}`}<small>${esc(e.state === 'pre' && e.date ? new Date(e.date).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : e.status || '')}</small></span><span>${esc(e.away)}</span></div>`).join('') || '<p>No matches.</p>'}</div>`;
    if (t === 'table') return `<div class="card"><h4>${esc(c.title)}</h4><table class="tbl"><tr><th>#</th><th>Team</th><th>P</th><th>GD</th><th>Pts</th></tr>${(c.rows || []).map(r => `<tr><td>${esc(r.rank ?? '')}</td><td>${esc(r.team)}</td><td>${esc(r.played ?? '')}</td><td>${esc(r.gd ?? '')}</td><td><b>${esc(r.points ?? r.wins ?? '')}</b></td></tr>`).join('')}</table></div>`;
    if (t === 'markets') return `<div class="card">${(c.items || []).map(m => { const sp = m.spark || [], lo = Math.min(...sp), hi = Math.max(...sp); const pts = sp.length > 1 ? sp.map((v, i) => `${(i / (sp.length - 1) * 300).toFixed(1)},${(34 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 30).toFixed(1)}`).join(' ') : ''; return `<div class="mk"><div><b style="font-weight:500">${esc(m.name)}</b> <span class="src">${esc(m.symbol || '')}</span></div><div class="p">${Number(m.price).toLocaleString('en-GB', { maximumFractionDigits: m.price < 1 ? 6 : 2 })} <span class="small muted">${esc(m.currency || '')}</span></div><div></div><div class="c">${pct(m.change_pct)}</div>${pts ? `<svg viewBox="0 0 300 36" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${(m.change_pct ?? 0) >= 0 ? 'var(--ok)' : 'var(--warn)'}" stroke-width="1.6"/></svg>` : ''}</div>`; }).join('')}</div>`;
    if (t === 'home') return `<div class="card"><div class="dchips">${(c.devices || []).filter(d => d.type !== 'scene').map(d => `<button class="dchip${d.on ? ' on' : ''}" data-act="dev-toggle" data-id="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div></div>`;
    if (t === 'iss') return `<div class="card"><h4>International Space Station</h4><dl class="kv"><dt>Over</dt><dd>${esc(c.over || 'the ocean')}</dd><dt>Position</dt><dd>${esc(c.lat)}°, ${esc(c.lon)}°</dd><dt>Height</dt><dd>${esc(c.alt_km)} km</dd><dt>Speed</dt><dd>${Number(c.speed_kmh).toLocaleString('en-GB')} km/h</dd>${c.dist_km != null ? `<dt>From you</dt><dd>${Number(c.dist_km).toLocaleString('en-GB')} km</dd>` : ''}${c.people?.length ? `<dt>On board</dt><dd>${esc(c.people.length)} people</dd>` : ''}</dl></div>`;
    if (t === 'radar') return this.radarCard(c);
    if (t === 'speed') return `<div class="card"><h4>Internet speed</h4><div class="speedo"><div><b>${esc(c.download_mbps)}</b><span>Down Mbps</span></div><div><b>${esc(c.upload_mbps)}</b><span>Up Mbps</span></div><div><b>${esc(c.ping_ms)}</b><span>Ping ms</span></div></div></div>`;
    if (t === 'network') return `<div class="card"><h4>${(c.devices || []).length} devices on your Wi-Fi</h4><ul class="list">${(c.devices || []).slice(0, 14).map(d => `<li><span class="grow">${esc(d.name || 'Unknown device')}${(c.new || []).includes(d.mac) ? ' <span class="tag-s auto">new</span>' : ''}</span><span class="meta">${esc(d.ip)}</span></li>`).join('')}</ul></div>`;
    if (t === 'photos') { const tk = api.token ? '&token=' + encodeURIComponent(api.token) : ''; return `<div class="card"><div class="photo-grid">${(c.items || []).map(x => `<figure><img loading="lazy" src="${esc(api.url(x.src) + tk)}" alt="${esc(x.what || 'Photo')}"><figcaption>${esc(x.date || '')}</figcaption></figure>`).join('')}</div></div>`; }
    if (t === 'checks') return `<div class="card"><h4>${esc(c.title || 'Check')}</h4><ul class="checks">${(c.items || []).map(x => `<li class="${x.ok ? 'ok' : 'bad'}"><b>${x.ok ? '✓' : '✗'} ${esc(x.step)}</b>${x.detail ? ` <span class="muted">${esc(x.detail)}</span>` : ''}</li>`).join('')}</ul></div>`;
    if (t === 'wifi') {   // a QR code guests scan to join (the password is never spoken)
      const e = v => String(v || '').replace(/([\\;,:"])/g, '\\$1'), open = c.security === 'nopass';
      const code = `WIFI:T:${open ? 'nopass' : (c.security || 'WPA')};S:${e(c.ssid)};${open ? '' : `P:${e(c.password)};`};`;
      let qr = ''; try { qr = qrSvg(code); } catch { qr = '<p class="small">That name and password are too long for a QR code.</p>'; }
      return `<div class="card wifi-card"><h4>Wi-Fi for guests</h4><div class="wifi-qr">${qr}</div><dl class="kv"><dt>Network</dt><dd>${esc(c.ssid)}</dd></dl>${open ? '' : `<details class="small"><summary>Show the password</summary><code class="wifi-pw">${esc(c.password)}</code></details>`}<p class="small muted">Point a phone's camera at the code to join.</p></div>`;
    }
    if (t === 'beam') return `<div class="card"><h4>From your ${esc(c.from || 'PC')}</h4><p style="white-space:pre-wrap;color:var(--ink)">${esc(c.text.slice(0, 600))}</p><div class="row gap"><button class="btn sm primary" data-act="copy" data-text="${esc(c.text.slice(0, 20000))}">Copy</button>${/^https?:\/\//.test(c.text.trim()) ? `<a class="btn sm" href="${esc(c.text.trim())}" target="_blank" rel="noopener">Open link</a>` : ''}</div></div>`;
    return '';
  },

  radarCard(c) {
    const R = 150, maxKm = Math.max(10, ...(c.planes || []).map(p => p.dist_km)) * 1.08;
    const dots = (c.planes || []).slice(0, 25).map(p => {
      const r = p.dist_km / maxKm * (R - 14), a = (p.bearing - 90) * Math.PI / 180;
      const x = R + r * Math.cos(a), y = R + r * Math.sin(a);
      const tr = ((p.track ?? 0) - 90) * Math.PI / 180;
      return `<g><line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x + 9 * Math.cos(tr)).toFixed(1)}" y2="${(y + 9 * Math.sin(tr)).toFixed(1)}" stroke="var(--acc2)" stroke-width="1.5"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="var(--acc2)"/><text x="${(x + 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" font-size="9" fill="currentColor" opacity=".8">${esc(p.callsign || p.reg || '')}</text></g>`;
    }).join('');
    const near = (c.planes || []).slice(0, 4);
    return `<div class="card"><h4>Planes overhead</h4><svg class="radar" viewBox="0 0 300 300"><defs><radialGradient id="rg"><stop offset="0" stop-color="rgba(var(--a),.18)"/><stop offset="1" stop-color="rgba(var(--a),0)"/></radialGradient></defs>
      <circle cx="150" cy="150" r="148" fill="url(#rg)" stroke="rgba(var(--a),.35)"/>${[0.33, 0.66].map(f => `<circle cx="150" cy="150" r="${(148 * f).toFixed(0)}" fill="none" stroke="rgba(var(--a),.2)"/>`).join('')}
      <path d="M150 2V298M2 150H298" stroke="rgba(var(--a),.15)"/><g class="sweep"><path d="M150 150 L150 2 A148 148 0 0 1 254 45 Z" fill="rgba(var(--a),.12)"/></g>
      <text x="150" y="14" text-anchor="middle" font-size="10" fill="currentColor" opacity=".6">N</text><circle cx="150" cy="150" r="3" fill="var(--acc)"/>${dots}</svg>
      <ul class="list">${near.map(p => `<li><span class="grow">${esc(p.callsign || p.reg || 'Unknown')} ${p.airline ? '· ' + esc(p.airline) : ''}<br><span class="meta">${esc(p.type || '')}${p.alt_ft ? ' · ' + Number(p.alt_ft).toLocaleString('en-GB') + ' ft' : ''}</span></span><span class="meta">${(p.dist_km * 0.621).toFixed(1)} mi</span></li>`).join('')}</ul></div>`;
  },

  weatherCard({ w, dayIndex = 0 }) {
    const d = w.days[dayIndex] || w.days[0];
    const now = dayIndex === 0 ? w.now : null;
    const deg = '°';
    const head = now
      ? `<div class="ico">${wxIcon(now.code, now.day)}</div><div><div class="temp">${Math.round(now.temp)}${deg}</div><div class="muted">${esc(cap(now.text))}${w.place ? ' · ' + esc(w.place) : ''}</div><div class="small muted">Feels like ${Math.round(now.feels)}${deg} · High ${Math.round(d.max)}${deg} low ${Math.round(d.min)}${deg} · Rain ${d.rain ?? 0}% · Wind ${Math.round(now.wind)} ${w.units === 'metric' ? 'km/h' : 'mph'}</div></div>`
      : `<div class="ico">${wxIcon(d.code)}</div><div><div class="temp">${Math.round(d.max)}${deg}</div><div class="muted">${esc(cap(d.text))} · low ${Math.round(d.min)}${deg}${w.place ? ' · ' + esc(w.place) : ''}</div><div class="small muted">Rain ${d.rain ?? 0}% · Sunrise ${esc(d.sunrise)} · Sunset ${esc(d.sunset)}</div></div>`;
    const days = w.days.slice(0, 7).map((x, i) => `<div><span>${i === 0 ? 'Today' : new Date(x.date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' })}</span>${wxIcon(x.code)}<b>${Math.round(x.max)}${deg}</b> ${Math.round(x.min)}${deg}</div>`).join('');
    return `<div class="card wxcard">${head}<div class="wxdays">${days}</div></div>`;
  },

  helpCard() {
    const groups = [
      ['Talk', '"Atlas" or "Atlas, <command>" · Ctrl+Alt+Space · click the core'],
      ['Food', '"I had two eggs and toast", "scan my food", "how many calories today?"'],
      ['Timers', '"10 minute pasta timer", "wake me up at 7", "start a focus session"'],
      ['Calendar', '"Add the dentist on Friday at 3pm to my calendar", "save that to my calendar", "what\'s on tomorrow?"'],
      ['Drive mode', '"I\'m heading to the Apple Store". I check on you if you stop for a while.'],
      ['Reminders', '"Remind me to call Mum at 6pm", "what are my reminders?"'],
      ['Lists and notes', '"Add milk to my shopping list", "take a note: ...", "remember my locker is 42"'],
      ['Info', '"Weather tomorrow", "news", "who is Ada Lovelace?", "define serendipity"'],
      ['Maths', '"15% of 240", "5 miles in km", "50 pounds in euros", "days until Christmas"'],
      ['Your computer', '"Lock my computer", "volume up", "open Spotify", "what\'s on my screen?"'],
      ['Phone', '"Call Mum", "text Dad I\'m on my way", "ring my phone", "directions to the station"'],
      ['Fun', '"Tell me a joke", "flip a coin", "roll a d20", "breathing exercise"'],
      ['Routines', '"I\'m home", "goodnight", "workout mode" (edit them in Settings)'],
      ['Money', '"I spent £12 on lunch", "Tom owes me a tenner", "how much have I spent this week?", "set a budget of £50 a week for takeaways"'],
      ['Parking', '"Remember where I parked", "I\'ve got 2 hours on the meter", "where did I park?"'],
      ['Typing and notes', '"Dictate" (then just talk), "take notes of this meeting", "fix the spelling in what I copied", "copy the text on my screen"'],
      ['New tricks', '"Change my wallpaper", "show the Wi-Fi for guests", "how much battery has my headset got?", "show me my memories"'],
      ['Anything else', 'Ask in your own words. The AI on your computer answers.'],
    ];
    return `<div class="card"><div class="help">${groups.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div></div>`;
  },

  // ------------------------------------------------ status line and caption
  setStatus(t) { $('#status').textContent = t; },
  setCaption(t) { $('#caption').textContent = t || ''; },
  toast(t, ms = 2600) {
    const el = $('#toast'); el.textContent = t; el.classList.add('on');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => el.classList.remove('on'), ms);
  },
  // learned suggestions (what you usually ask for around now) come first, marked with a spark
  learnedChips: [],
  setChips(list) {
    const base = list === this.defaultChips || !list ? this.mergeChips() : list.map(c => ({ text: c }));
    $('#chips').innerHTML = base.map(c => `<button class="chip${c.learned ? ' learned' : ''}" data-say="${esc(c.text)}"${c.learned ? ' title="You often ask for this around now"' : ''}>${c.learned ? I.sparkle : ''}${esc(c.text)}</button>`).join('');
  },
  mergeChips() {
    const seen = new Set(), out = [];
    for (const c of [...this.learnedChips.slice(0, 3).map(t => ({ text: t, learned: true })), ...(this.defaultChips || []).map(t => ({ text: t }))]) {
      const k = c.text.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
      if (!seen.has(k)) { seen.add(k); out.push(c); }
    }
    return out.slice(0, 6);
  },

  // ------------------------------------------------ panels
  fill(name, html) { $$(`[data-panel="${name}"]`).forEach(el => { if (el.innerHTML !== html) el.innerHTML = html; }); },
  renderAll() { this.renderHealth(); this.renderTimers(); this.renderTasks(); this.renderNotes(); this.renderSystem(); },

  renderHealth() {
    const g = store.d.goals, tot = store.totals(), items = store.foodToday();
    const p = Math.min(1, tot.kcal / (g.kcal || 2000));
    const over = tot.kcal > g.kcal;
    const C = 2 * Math.PI * 50;
    const left = g.kcal - tot.kcal;
    const water = store.waterToday();
    const drops = Array.from({ length: Math.max(g.water, Math.min(16, water)) }, (_, i) =>
      `<button class="drop${i < water ? ' on' : ''}" data-act="water" data-n="${i + 1}" aria-label="${i + 1} glasses">${I.drop}</button>`).join('');
    const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
    const vals = days.map(d => store.totals(dayKey(d)).kcal);
    const max = Math.max(g.kcal * 1.25, ...vals, 1);
    const week = days.map((d, i) => `<div class="col${i === 6 ? ' today' : ''}${vals[i] > g.kcal ? ' over' : ''}" title="${nf(vals[i])} kcal"><i style="height:${Math.round(vals[i] / max * 100)}%"></i><span>${d.toLocaleDateString('en-GB', { weekday: 'narrow' })}</span></div>`).join('');
    const w = store.d.weight;
    const lastW = w.at(-1), weekAgo = [...w].reverse().find(x => x.d <= dayKey(addDays(new Date(), -7)));
    const kgFmt = kg => store.d.profile.units === 'us' ? `${fmtNum(kg * 2.20462, 1)} lb` : store.d.profile.units === 'uk' ? `${Math.floor(kg / 6.35029)} st ${Math.round((kg / 6.35029 % 1) * 14)} lb` : `${fmtNum(kg, 1)} kg`;
    this.fill('health', `
      <div class="gauge">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="50" fill="none" style="stroke:rgba(var(--a),.13)" stroke-width="9"/>
          <circle cx="60" cy="60" r="50" fill="none" style="stroke:${over ? 'var(--warn)' : 'var(--acc)'};filter:drop-shadow(0 0 4px rgba(var(--a),.6))" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - p)).toFixed(2)}" transform="rotate(-90 60 60)"/>
          <text x="60" y="58" text-anchor="middle" fill="currentColor" font-size="13" opacity=".6">kcal</text>
          <text x="60" y="76" text-anchor="middle" fill="currentColor" font-size="12" opacity=".6">${Math.round(tot.kcal / (g.kcal || 2000) * 100)}%</text>
        </svg>
        <div>
          <div class="big">${nf(tot.kcal)}</div>
          <div class="of">of ${nf(g.kcal)} kcal · ${left >= 0 ? nf(left) + ' left' : nf(-left) + ' over'}</div>
          <div class="sub" style="margin-top:10px">Protein <span class="num">${fmtNum(tot.protein, 0)} / ${g.protein} g</span></div>
          <div class="bar"><i style="width:${Math.min(100, tot.protein / (g.protein || 1) * 100)}%"></i></div>
        </div>
      </div>
      <div class="sub">Water <span class="num">${water} of ${g.water} glasses</span></div>
      <div class="water">${drops}</div>
      <div class="sub">Today <button class="btn sm" data-act="cam-food">Scan food</button></div>
      ${items.length ? `<ul class="list">${[...items].reverse().map(x => `<li><span class="meta">${esc(fmtTime(new Date(x.t), store.d.profile.clock24))}</span><span class="grow">${esc(x.desc)}</span><span class="meta">${nf(x.kcal)}</span><button class="x" data-act="del-food" data-id="${esc(x.id)}" aria-label="Remove">${I.close}</button></li>`).join('')}</ul>`
        : '<p class="empty">Nothing logged today.</p>'}
      <div class="sub">Last 7 days</div>
      <div class="week">${week}<div class="goal" style="bottom:calc(${Math.round(g.kcal / max * 100)}% * (76 - 18) / 76 + 18px)"></div></div>
      ${lastW ? `<div class="sub">Weight <span class="num">${esc(kgFmt(lastW.kg))}${weekAgo ? ` · ${lastW.kg - weekAgo.kg <= 0 ? '' : '+'}${fmtNum(lastW.kg - weekAgo.kg, 1)} kg this week` : ''}</span></div>` : ''}
    `);
  },

  renderTimers() {
    const timers = this.state.timers(), sw = this.state.stopwatch(), now = Date.now();
    const alarms = [...store.d.alarms].sort((a, b) => a.at - b.at);
    const tHtml = timers.length ? timers.map(t => {
      const left = (t.end - now) / 1000, p = Math.max(0, Math.min(1, 1 - left / t.dur));
      return `<div class="timer"><div class="row between"><span class="t">${fmtClockLeft(left)}</span><button class="x" data-act="del-timer" data-id="${esc(t.id)}" aria-label="Cancel timer">${I.close}</button></div><div class="lbl">${esc(t.label ? cap(t.label) : 'Timer')} · ${esc(fmtDur(t.dur, true))}</div><div class="bar"><i style="width:${(p * 100).toFixed(1)}%"></i></div></div>`;
    }).join('') : '<p class="empty">Idle</p>';
    const swHtml = sw ? `<div class="timer"><div class="row between"><span class="t">${fmtClockLeft(sw.elapsed / 1000)}</span><span class="row gap"><button class="btn sm" data-say="${sw.running ? 'stop the stopwatch' : 'resume the stopwatch'}">${sw.running ? 'Stop' : 'Resume'}</button><button class="btn sm" data-say="reset the stopwatch">Reset</button></span></div><div class="lbl">Stopwatch</div></div>` : '';
    const aHtml = alarms.length ? `<ul class="list">${alarms.map(a => `<li><span class="grow"><b class="num" style="font-weight:500">${esc(fmtTime(new Date(a.at), store.d.profile.clock24))}</b> <span class="muted small">${esc(a.repeat ? (a.repeat === 'daily' ? 'every day' : 'weekdays') : relDay(new Date(a.at)))}${a.label ? ' · ' + esc(a.label) : ''}</span></span><button class="x" data-act="del-alarm" data-id="${esc(a.id)}" aria-label="Delete alarm">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">No alarms.</p>';
    this.fill('timers', `${tHtml}${swHtml}
      <div class="row gap wrap" style="margin-top:10px">${[1, 5, 10, 25].map(m => `<button class="btn sm" data-say="set a ${m} minute timer">${m} min</button>`).join('')}</div>
      <div class="sub">Alarms</div>${aHtml}
      `);
  },

  renderTasks() {
    const now = Date.now();
    const rem = store.d.reminders.filter(r => !r.done).sort((a, b) => (a.at || 9e15) - (b.at || 9e15));
    const todos = store.d.todos, shop = store.d.shopping;
    const item = (kind, x) => `<li class="${x.done ? 'done' : ''}"><button class="check${x.done ? ' on' : ''}" data-act="tick" data-kind="${kind}" data-id="${esc(x.id)}" aria-label="Done">${x.done ? I.check : ''}</button><span class="grow">${esc(x.text)}</span><button class="x" data-act="del" data-kind="${kind}" data-id="${esc(x.id)}" aria-label="Delete">${I.close}</button></li>`;
    const evs = store.d.events.filter(e => e.start > now - (e.allDay ? 86400e3 : 3600e3)).sort((a, b) => a.start - b.start).slice(0, 12);
    const lists = Object.entries(store.d.lists || {});
    this.fill('tasks', `
      <div class="sub">Calendar</div>
      ${evs.length ? `<ul class="list">${evs.map(e => `<li><span class="grow">${esc(e.title)}<br><span class="meta">${esc(cap(relDay(new Date(e.start)).replace(/^on /, '')) + (e.allDay ? ', all day' : ' at ' + fmtTime(new Date(e.start), store.d.profile.clock24)))}</span></span><button class="btn sm" data-act="ics" data-id="${esc(e.id)}" title="Add to your phone or computer's calendar app">${IOS ? 'Add to iPhone' : 'Add to calendar'}</button><button class="x" data-act="del" data-kind="events" data-id="${esc(e.id)}" aria-label="Delete event">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">Nothing scheduled.</p>'}
      <div class="sub">Reminders</div>
      ${rem.length ? `<ul class="list">${rem.map(r => `<li><span class="grow">${esc(r.text)}</span><span class="meta">${r.at ? esc((r.at < now ? 'due ' : '') + relDayShort(r.at) + ' ' + fmtTime(new Date(r.at), store.d.profile.clock24)) : ''}</span><button class="x" data-act="del" data-kind="reminders" data-id="${esc(r.id)}" aria-label="Delete">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">No reminders.</p>'}
      <div class="sub">To do</div>
      ${todos.length ? `<ul class="list">${todos.map(x => item('todos', x)).join('')}</ul>` : '<p class="empty">Empty.</p>'}
      <form data-form="todos" class="row gap" style="margin-top:6px"><input class="inp" placeholder="Add a task" aria-label="Add a task"><button class="icon-btn" aria-label="Add">${I.plus}</button></form>
      <div class="sub">Shopping</div>
      ${shop.length ? `<ul class="list">${shop.map(x => item('shopping', x)).join('')}</ul>` : '<p class="empty">Empty.</p>'}
      <form data-form="shopping" class="row gap" style="margin-top:6px"><input class="inp" placeholder="Add an item" aria-label="Add a shopping item"><button class="icon-btn" aria-label="Add">${I.plus}</button></form>
      ${lists.map(([name, items]) => `<div class="sub">${esc(cap(name))}<button class="x" data-act="del-list" data-name="${esc(name)}" aria-label="Delete list">${I.close}</button></div>
        ${items.length ? `<ul class="list">${items.map(x => `<li class="${x.done ? 'done' : ''}"><button class="check${x.done ? ' on' : ''}" data-act="tick-list" data-name="${esc(name)}" data-id="${esc(x.id)}" aria-label="Done">${x.done ? I.check : ''}</button><span class="grow">${esc(x.text)}</span><button class="x" data-act="del-list-item" data-name="${esc(name)}" data-id="${esc(x.id)}" aria-label="Delete">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">Empty.</p>'}`).join('')}
    `);
  },

  renderNotes() {
    const notes = [...store.d.notes].reverse(), mem = [...store.d.memory].reverse();
    this.fill('notes', `
      <form data-form="notes" class="row gap"><input class="inp" placeholder="Write a note" aria-label="Write a note"><button class="icon-btn" aria-label="Save note">${I.plus}</button></form>
      ${notes.length ? `<ul class="list" style="margin-top:6px">${notes.map(n => `<li><span class="grow">${esc(n.text)}<br><span class="meta">${esc(new Date(n.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</span></span><button class="x" data-act="del" data-kind="notes" data-id="${esc(n.id)}" aria-label="Delete note">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">No notes.</p>'}
      <div class="sub">Things I remember</div>
      ${mem.length ? `<ul class="list">${mem.map(m => `<li><span class="grow">${esc(m.text)}</span><button class="x" data-act="del" data-kind="memory" data-id="${esc(m.id)}" aria-label="Forget">${I.close}</button></li>`).join('')}</ul>` : '<p class="empty">No facts stored.</p>'}
    `);
  },

  renderSystem() {
    const info = api.info, ai = info?.ai || {}, vo = info?.voice || {}, pc = this.state.pc(), bat = this.state.battery();
    let aiLine, aiExtra = '';
    if (!api.online) aiLine = '<span class="pill off">Computer offline</span>';
    else if (!info) aiLine = '<span class="pill">Checking</span>';
    else if (ai.pull?.status && !['success', 'error', ''].includes(ai.pull.status)) {
      aiLine = `<span class="pill">Downloading ${ai.pull.pct || 0}%</span>`;
      aiExtra = `<div class="bar"><i style="width:${ai.pull.pct || 0}%"></i></div><p class="small muted" style="margin:6px 0 0">Downloading ${esc(ai.pull.model || '')} (${ai.pull.total_bytes ? fmtNum(ai.pull.total_bytes / 1e9, 1) + ' GB' : 'a few GB'}). One time only.</p>`;
    } else if (ai.running && ai.model) aiLine = `<span class="pill on">Online</span>`;
    else if (ai.running) { aiLine = '<span class="pill off">No model</span>'; aiExtra = `<button class="btn sm" data-act="ai-pull" style="margin-top:8px">Download ${esc(ai.configured || 'gemma3:4b')}</button>`; }
    else if (ai.installed) aiLine = '<span class="pill">Starting</span>';
    else { aiLine = '<span class="pill off">Not installed</span>'; aiExtra = `<p class="small muted" style="margin:6px 0 0">AI engine offline.</p><a class="btn sm" href="https://ollama.com/download" target="_blank" rel="noopener" style="margin-top:8px;display:inline-flex;align-items:center">Get Ollama</a>`; }
    const voiceLine = api.voiceReady && store.dev.engine !== 'system' ? `Neural · ${esc((vo.voices || []).find(v => v.id === vo.voice)?.label || vo.voice || '')}`
      : Object.keys(vo.downloading || {}).length ? `Downloading ${Object.values(vo.downloading)[0]}%` : 'Device voice';
    const meter = (k, v, suffix = '%') => v == null ? '' : `<div class="meter"><span class="muted">${k}</span><div class="bar${v > 85 ? ' warn' : ''}"><i style="width:${Math.min(100, v)}%"></i></div><b>${Math.round(v)}${suffix}</b></div>`;
    this.fill('system', `
      <dl class="kv">
        <dt>AI brain</dt><dd>${aiLine}</dd>
        ${ai.model ? `<dt>Model</dt><dd>${esc(ai.model)}${ai.vision ? ' · can see images' : ''}</dd>` : ''}
        <dt>Voice</dt><dd>${voiceLine}</dd>
        <dt>Computer</dt><dd>${api.online ? esc(info?.host || 'Connected') : 'Not reachable'}</dd>
        <dt>This device</dt><dd>${isHost ? 'Host computer' : api.paired ? 'Paired' : 'Not paired'}${bat ? ` · battery ${bat.level}%${bat.charging ? ' charging' : ''}` : ''}</dd>
      </dl>
      ${aiExtra}
      ${pc ? `<div class="sub">Computer load</div>${meter('CPU', pc.cpu)}${meter('Memory', pc.ram)}${meter('Disk', pc.disk)}${pc.battery != null ? meter('Battery', pc.battery) : ''}
        <p class="small muted" style="margin:4px 0 0">${esc(pc.os || '')}${pc.uptime_s ? ' · up ' + esc(fmtDur(pc.uptime_s, true)) : ''}</p>` : ''}
      <div class="row gap wrap" style="margin-top:12px">
        ${isHost ? '<button class="btn sm" data-act="connect-phone">Connect phone</button>' : ''}
        <button class="btn sm" data-act="settings">Settings</button>
        <button class="btn sm" data-say="help">Commands</button>
      </div>`);
  },

  // ------------------------------------------------ sheets
  openSheet(title, html, mount) {
    $('#sheetTitle').textContent = title;
    $('#sheetBody').innerHTML = html;
    $('#sheet').hidden = false;
    mount?.($('#sheetBody'));
  },
  closeSheet() { $('#sheet').hidden = true; $('#sheetBody').innerHTML = ''; },
};

const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function relDayShort(ms) {
  const r = relDay(new Date(ms));
  return r === 'today' ? '' : r.replace(/^on /, '');
}
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');

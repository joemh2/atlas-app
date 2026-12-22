// Settings, phone connection and pairing screens.
import { $, $$, esc, uid, dayKey, cap, everyday } from './util.js';
import { api, isHost } from './api.js';
import { store, SHARED_DEFAULTS } from './store.js';
import { voice, iOS } from './voice.js';
import { ui } from './ui.js';
import { qrSvg } from './qr.js';
import { solo } from './solo.js';

const THEMES = [['starlight', '#cfe0ff', 'Starlight'], ['red', '#ff3b30', 'Red'], ['solar', '#ffc56b', 'Solar'], ['nebula', '#b9a2ff', 'Nebula'], ['verdant', '#6fe3a8', 'Verdant'], ['holo', '#3fd2ff', 'Holo'], ['glacier', '#d6ecff', 'Glacier'], ['mono', '#e8eaed', 'Mono']];
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(label)}</option>`;
// how long ATLAS waits after you stop talking (ear.py PAUSES); when you trail off mid-sentence it always waits longer
const PAUSES = [[0.7, 'Quick'], [0.9, 'Normal'], [1.4, 'Patient'], [2.2, 'Very patient']];
const pauseField = cur => {
  const near = PAUSES.reduce((a, b) => Math.abs(b[0] - (cur || 0.9)) < Math.abs(a[0] - (cur || 0.9)) ? b : a)[0];
  return `<label class="field"><span>Wait for me to finish talking</span><select id="earPause">${PAUSES.map(([v, l]) => opt(String(v), l, String(near))).join('')}</select></label>`;
};
const learnTog = (key, label, small) => { const l = store.d.profile.learn || {}; return `<label class="toggle"><span>${esc(label)}<small>${esc(small)}</small></span><input type="checkbox" class="switch" data-learn="${key}" ${l[key] !== false ? 'checked' : ''}></label>`; };
const tog = (key, label, on, small = '', attr = 'data-d') => `<label class="toggle"><span>${esc(label)}</span><input type="checkbox" class="switch" ${attr}="${key}"${on ? ' checked' : ''}></label>`;

export function openSettings(A, section) {
  const p = store.d.profile, g = store.d.goals, dev = store.dev, info = api.info || {}, vo = info.voice || {}, ai = info.ai || {};
  const sysVoices = voice.systemVoices();
  const html = `
    <h3 id="s-you">You</h3>
    <div class="grid2">
      <label class="field"><span>Your name</span><input data-p="name" value="${esc(p.name)}" placeholder="What should I call you?" autocomplete="given-name"></label>
      <label class="field"><span>Call me</span><select data-p="hon">${[['sir', 'Sir'], ["ma'am", "Ma'am"], ['name', 'My name'], ['boss', 'Boss'], ['captain', 'Captain'], ['none', 'Nothing']].map(([v, l]) => opt(v, l, p.hon)).join('')}${!['sir', "ma'am", 'name', 'boss', 'captain', 'none'].includes(p.hon) ? opt(p.hon, p.hon, p.hon) : ''}</select></label>
      <label class="field"><span>Assistant name</span><input data-p="assistant" value="${esc(p.assistant)}" maxlength="20"></label>
      <label class="field"><span>Wake phrases (comma separated)</span><input data-p="wake" value="${esc((p.wake || []).join(', '))}"></label>
      ${(() => { const n = String(p.assistant || 'atlas').toLowerCase(), off = (p.wake || []).filter(x => everyday(x) && !String(x).toLowerCase().split(/\s+/).includes(n)); return off.length && api.info?.ear?.strict !== false ? `<p class="note">Ignored while Strict wake word is on, because they're everyday words: ${esc(off.join(', '))}.</p>` : ''; })()}
      <label class="field"><span>Home city (for weather)</span><input data-p="city" value="${esc(p.city || '')}" placeholder="For example London"></label>
      <label class="field"><span>Music service</span><select data-p="music">${opt('youtube', 'YouTube', p.music || 'youtube')}${opt('youtube_music', 'YouTube Music', p.music)}${opt('apple_music', 'Apple Music', p.music)}${opt('spotify', 'Spotify', p.music)}</select></label>
      <label class="field"><span>Units</span><select data-p="units">${opt('uk', 'UK (°C, mph, stone)', p.units)}${opt('metric', 'Metric (°C, km/h, kg)', p.units)}${opt('us', 'US (°F, mph, lb)', p.units)}</select></label>
      <label class="field"><span>Birthday</span><input type="date" data-p="birthday" value="${esc(p.birthday && !p.birthday.startsWith('0000') ? p.birthday : '')}"></label>
    </div>
    ${window.isSecureContext && navigator.geolocation ? '<button class="btn sm" id="useLoc">Use my current location</button>' : ''}
    ${tog('clock24', '24-hour clock', p.clock24, '', 'data-pb')}

    <h3 id="s-voice">Voice</h3>
    ${voiceSection(vo, dev, sysVoices)}
    <div class="grid2">
      <label class="field"><span>Speed <b id="rateV">${dev.rate}</b></span><input type="range" min="0.7" max="1.4" step="0.05" data-d="rate" value="${dev.rate}"></label>
      <label class="field"><span>Pitch (device voice) <b id="pitchV">${dev.pitch}</b></span><input type="range" min="0.6" max="1.4" step="0.05" data-d="pitch" value="${dev.pitch}"></label>
    </div>
    ${tog('speak', 'Speak replies out loud', dev.speak)}
    ${tog('sounds', 'Interface sounds', dev.sounds)}
    <div class="row gap" style="margin-top:10px"><button class="btn sm" id="testVoice">Test voice</button></div>

    <h3 id="s-listen">Listening and conversation</h3>
    ${isHost && api.info?.ear?.available ? tog('handsFree', 'Wake word', !!api.info.ear.enabled, `"${esc(cap(String((p.wake || ['atlas'])[0])))}" · PC microphone${api.info.ear.device ? ' (' + esc(api.info.ear.device) + ')' : ''} · local Whisper · always on, also from the tray · nothing recorded`)
      : voice.canListen ? tog('handsFree', 'Hands-free', dev.handsFree, `Listens for "${esc(cap(String((p.wake || ['atlas'])[0])))}" while ATLAS is on screen.`) : `<p class="note">${iOS && !window.isSecureContext ? 'The in-app microphone needs the secure connection. On your computer, open Settings, then Connect phone, and follow the steps. Until then, use the microphone on your keyboard.' : 'This browser cannot do speech recognition. Use Chrome, Edge or Safari, or type.'}</p>`}
    ${api.info?.ear ? pauseField(api.info.ear.pause) : ''}
    ${isHost && api.info?.ear?.available ? hearingBlock() : ''}
    ${isHost && api.info?.ear?.available ? tog('earTick', 'Sound when I hear my name', dev.earTick !== false) : ''}
    ${tog('smartAll', 'Let the AI answer everything except instant commands (smarter, like in calls; a moment slower)', dev.smartAll !== false)}
    ${isHost && api.info?.ear?.available ? tog('alarmListen', 'Alarm listener: if a smoke alarm (or any alarm) keeps beeping near the PC, tell me here, in my headset and on my phone', api.info.ear.alarm_listen !== false) : ''}
    ${isHost && api.info?.ear?.available ? tog('wakeStrict', 'Strict wake word: only “Atlas” itself wakes it, not sound-alikes like “at last”', api.info.ear.strict !== false) : ''}
    ${isHost && api.info?.ear?.available ? tog('earClap', 'Double-clap to wake (keyboard and mouse clicks or game sounds can set it off)', api.info.ear.clap === true) : ''}
    ${tog('followUp', 'Follow-up window', dev.followUp !== false, 'Listens for ~7 s after each reply; no wake word needed.')}
    ${tog('bargeIn', 'Let me interrupt', dev.bargeIn !== false, 'Start talking while ATLAS is speaking and it stops to listen. Needs Whisper on your PC; works best with headphones.')}
    <label class="field"><span>Speech recognition</span><select data-d="stt">${opt('auto', 'Automatic (best available)', dev.stt || 'auto')}${opt('whisper', 'Whisper on my PC (most accurate, works offline)', dev.stt)}${opt('browser', "This device's speech recognition", dev.stt)}</select></label>
    <p class="small muted" style="margin-top:-4px">${earsLine(info.ears)}</p>
    <label class="field"><span>Speech language</span><select data-d="lang">${[['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['en-IE', 'English (Ireland)'], ['en-AU', 'English (Australia)'], ['en-IN', 'English (India)'], ['en-CA', 'English (Canada)']].map(([v, l]) => opt(v, l, dev.lang)).join('')}</select></label>

    <h3 id="s-briefing">Daily briefing</h3>
    <p class="small muted" style="margin:0 0 6px">weather · agenda · follow-ups · research · team · markets · headlines</p>
    <div class="grid2">
      <label class="field"><span>Your team</span><input data-p="team" value="${esc(p.team || '')}" placeholder="For example Arsenal or Lakers"></label>
      <label class="field"><span>Markets to watch (comma separated)</span><input data-p="watch" value="${esc((p.watch || []).join(', '))}" placeholder="Bitcoin, Apple, FTSE 100"></label>
    </div>
    ${tog('autoBrief', 'Brief me the first time I wake ATLAS each morning', p.autoBrief !== false, '', 'data-pb')}

    ${location.protocol === 'atlas:' ? `<p class="small muted" style="margin:0 0 8px">This iPhone's copy of ATLAS: version ${esc(document.querySelector('meta[name=atlas-version]')?.content || '?')}${api.info?.version ? ` (your PC has ${esc(api.info.version)})` : ''}.</p><button class="btn sm" id="pageUpd">Update from my PC now</button>` : ''}
    <h3 id="s-look">Look</h3>
    <label class="field"><span>Design</span><select id="lookSel">${opt('meridian', 'Night sky (new in 4.6)', dev.look || 'meridian')}${opt('film', 'Classic HUD', dev.look)}${opt('plain', 'Classic HUD without film effects', dev.look)}</select></label>
    <p class="small muted" style="margin:10px 0 8px">Colours: <span id="themeName">${esc((THEMES.find(t => t[0] === dev.theme) || [, , 'Custom'])[2])}</span></p>
    <div class="swatches">${THEMES.map(([id, c, l]) => `<button class="swatch" data-theme-pick="${id}" aria-pressed="${dev.theme === id}" title="${l}" aria-label="${l}" style="background:radial-gradient(circle at 35% 30%,#fff,${c} 55%);color:${c}"></button>`).join('')}</div>
    ${tog('display', 'Smart display: keep this screen on with the clock and sky, listen for "Atlas", dim at night', !!dev.display)}
    ${tog('motion', 'Reduce motion', dev.motion === 'reduced')}

    ${isHost ? `<h3 id="s-calls">Phone calls</h3>
    <div class="grid2">
      <label class="field"><span>ATLAS's Linphone username</span><input id="phUser" autocomplete="off" spellcheck="false" value="${esc(api.info?.phone?.user || '')}"></label>
      <label class="field"><span>ATLAS's Linphone password</span><input id="phPass" type="password" autocomplete="new-password"></label>
      <label class="field"><span>Your Linphone address</span><input id="phTarget" autocomplete="off" spellcheck="false" placeholder="you@sip.linphone.org" value="${esc(api.info?.phone?.target || '')}"></label>
    </div>
    ${tog('phRem', 'Call me for reminders and alarms', !!api.info?.phone?.reminders, '', 'data-ph')}
    ${tog('phAns', 'Answer when I ring ATLAS', api.info?.phone?.answer !== false, '', 'data-ph')}
    <div class="row gap" style="margin-top:8px"><button class="btn sm" id="phSave">Save</button><button class="btn sm" id="phTest">Test call</button><span class="small muted" id="phState"></span></div>` : ''}
    ${isHost ? pilotSection() + mailSection() + discordSection() + extrasSection() : ''}
    <h3 id="s-mods">Upgrades</h3>
    ${isHost ? `<div class="row between" style="margin-bottom:6px"><span>Claude Code <small class="muted" id="ccState">…</small></span>
      <span class="row gap"><button class="btn sm" id="ccInstall">Install Claude Code</button><button class="btn sm" id="ccSignin">Sign in</button></span></div>
    <p class="small muted" id="ccLast"></p>
    <div class="row gap" style="margin:0 0 6px"><button class="btn sm" id="ccTest">Test upgrades</button><button class="btn sm" id="ccClear" hidden>Clear the stuck upgrade</button></div>
    <div id="ccTestOut"></div>
    <div id="verList"></div>` : ''}
    <div id="modList"><p class="empty">…</p></div>
    <h3 id="s-ai">AI brain</h3>
    ${isHost ? `<div class="grid2">
      <label class="field"><span>Claude API key</span><input id="clKey" type="password" autocomplete="new-password" spellcheck="false"></label>
      <label class="field"><span>Everyday model</span><select id="clModel"><option value="claude-haiku-5-5">Claude Haiku 5.5 (fast)</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5</option></select></label>
    </div>
    ${tog('clOn', 'Use Claude as the brain', !!api.info?.ai?.cloud?.on, '', 'data-cl')}
    ${tog('clSmart', 'Smarter answers: Sonnet for real questions (costs more)', !!api.info?.ai?.cloud?.smart, '', 'data-cl')}
    ${api.info?.ai?.cloud?.spent ? `<p class="small muted">Claude has cost about $${api.info.ai.cloud.spent.month.toFixed(2)} this month ($${api.info.ai.cloud.spent.today.toFixed(2)} today). Not counted: PC control, and this phone answering on its own.</p>` : ''}
    <label class="field"><span>Monthly limit in dollars (0 = none). Past it, the cheaper Haiku answers everything.</span><input id="clLimit" type="number" min="0" step="1" value="${esc(api.info?.ai?.cloud?.limit || 0)}"></label>
    <div class="row gap" style="margin:6px 0 10px"><button class="btn sm" id="clSave">Save and test</button><span class="small muted" id="clState"></span></div>` : ''}
    ${aiSection(ai)}
    ${isHost ? '' : soloBlock()}

    ${isHost ? `<h3 id="s-always">Always on</h3>
    
    <label class="toggle"><span>Start ATLAS when this computer starts<small>Runs quietly in the background. Open it any time at localhost:${esc(info.http_port || 8765)}.</small></span><input type="checkbox" class="switch" id="autostart"${info.always?.autostart ? ' checked' : ''}></label>
    <label class="toggle"><span>Keep this computer awake while ATLAS runs<small>The screen can still turn off.</small></span><input type="checkbox" class="switch" id="keepAwake"${info.always?.keep_awake ? ' checked' : ''}></label>` : ''}

    ${isHost ? `<h3 id="s-phone">Phone</h3><div class="row gap wrap"><button class="btn primary sm" id="openConnect">Connect phone</button><button class="btn sm" id="unpair">Unpair all phones</button></div>` : ''}

    <h3 id="s-learning">Learning</h3>
    
    ${learnTog('all', 'Learn from our conversations', 'Facts about you, and a nightly self-review.')}
    ${learnTog('lessons', 'Learn from my mistakes', 'When you correct it, it works out a rule so it doesn\'t happen again.')}
    ${learnTog('shortcuts', 'Learn shortcuts', 'Commands that worked twice happen instantly after that.')}
    ${learnTog('habits', 'Learn my routine', 'Suggestions for what you usually ask at this time of day, and ideas for new routines.')}
    ${learnTog('curiosity', 'Research what you couldn\'t answer', 'Looks it up overnight and tells you in the briefing.')}
    <div class="row gap wrap" style="margin-top:8px"><button class="btn sm" data-goto="brain">See what it has learned</button><button class="btn sm danger" id="forgetLearning">Reset what it has learned</button></div>

    <h3 id="s-home">Smart home</h3>
    <p class="small muted" style="margin:0 0 8px">Hue · WiZ · Kasa/Tapo · Shelly · Yeelight · Govee (LAN) · Home Assistant</p>
    <div class="row gap wrap"><button class="btn sm" data-goto="devices">Open devices</button><button class="btn sm" data-act="home-connect">Connect a hub</button><button class="btn sm" data-act="home-scan">Scan again</button></div>

    <h3 id="s-wake">Turn your PC on from your phone</h3>
    <p class="small muted" style="margin:0 0 8px">Power-on uses Wake-on-LAN: wired Ethernet, WOL enabled in BIOS, ErP off. ATLAS configures the Windows side.</p>
    <div class="row gap wrap"><button class="btn sm" data-goto="system">Check Wake-on-LAN</button></div>

    <h3 id="s-iphone">iPhone app and Siri</h3>
    ${iphoneSection(info)}

    <h3 id="s-routines">Routines</h3>
    
    <div id="routines"></div>
    <button class="btn sm" id="addRoutine">Add routine</button>

    <h3 id="s-contacts">Contacts</h3>
    
    <div id="contacts"></div>
    <button class="btn sm" id="addContact">Add contact</button>

    <h3 id="s-apps">Computer apps</h3>
    
    <div id="apps"></div>
    <button class="btn sm" id="addApp">Add app</button>

    <h3 id="s-health">Health goals</h3>
    <div class="grid2">
      <label class="field"><span>Calories per day</span><input type="number" inputmode="numeric" min="800" max="6000" step="50" data-g="kcal" value="${g.kcal}"></label>
      <label class="field"><span>Protein per day (g)</span><input type="number" inputmode="numeric" min="10" max="400" data-g="protein" value="${g.protein}"></label>
      <label class="field"><span>Glasses of water per day</span><input type="number" inputmode="numeric" min="1" max="20" data-g="water" value="${g.water}"></label>
    </div>
    

    <h3>Notifications</h3>
    ${'Notification' in window ? `<p class="small muted" style="margin:0 0 8px">Status: ${esc(Notification.permission)}. Alerts for reminders and timers when ATLAS is in the background.</p><button class="btn sm" id="notifyBtn">Allow notifications</button>` : ''}

    <h3>Your data</h3>
    <div class="row gap wrap"><button class="btn sm" id="exportBtn">Download backup</button><label class="btn sm" style="display:inline-flex;align-items:center">Restore backup<input type="file" accept="application/json,.json" id="importFile" hidden></label><button class="btn sm danger" id="resetBtn">Erase everything</button></div>
    

    <h3>About</h3>
    <p class="small muted">ATLAS ${esc(info.version || '')}. AI by Ollama running locally${ai.model ? ' (' + esc(ai.model) + ')' : ''}. Weather from Open-Meteo, facts from Wikipedia. No API keys.</p>`;

  ui.openSheet('Settings', html, body => {
    const upd = (fn) => store.update('profile', fn);
    $$('[data-p]', body).forEach(el => el.addEventListener('change', () => {
      const k = el.dataset.p; let v = el.value.trim();
      if (k === 'wake') v = v.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      if (k === 'watch') v = v.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6);
      if (k === 'birthday' && !v) v = '';
      if (k === 'assistant' && !v) v = 'ATLAS';
      upd(x => { x[k] = v; if (k === 'city') { x.lat = null; x.lon = null; } if (k === 'name' && v && x.hon === 'none') x.hon = 'name'; });
    }));
    $$('[data-pb]', body).forEach(el => el.addEventListener('change', () => upd(x => { x[el.dataset.pb] = el.checked; })));
    $$('[data-g]', body).forEach(el => el.addEventListener('change', () => store.update('goals', x => { x[el.dataset.g] = Math.max(1, Number(el.value) || SHARED_DEFAULTS.goals[el.dataset.g]); })));
    if ($('#phSave', body)) {
      const phState = async () => { const st = await api.get('/api/phone').catch(() => null); if (!st || !$('#phPass', body)) return;  // settings closed meanwhile
        if ($('#phUser', body) && !$('#phUser', body).value) $('#phUser', body).value = st.user || '';
        if ($('#phTarget', body) && !$('#phTarget', body).value) $('#phTarget', body).value = st.target || '';
        $('#phPass', body).placeholder = st.configured ? '•••••••• (saved)' : '';
        const line = st.line && st.answer ? ` · line ${st.line.state}${st.line.state === 'ready' ? ` (ring ${st.user}@sip.linphone.org)` : st.line.error ? ': ' + st.line.error : ''}` : '';
        $('#phState', body).textContent = st.configured ? `${st.state}${st.error ? ' · ' + st.error : ''}${line}` : 'not set up'; };
      phState();
      const save = () => api.post('/api/phone/setup', { user: $('#phUser', body).value.trim(), target: $('#phTarget', body).value.trim(), pass: $('#phPass', body).value,
        reminders: $('[data-ph="phRem"]', body)?.checked, answer: $('[data-ph="phAns"]', body)?.checked }).then(st => { $('#phPass', body).value = ''; api.refreshInfo(); phState(); return st; });
      $('#phSave', body).addEventListener('click', () => save().then(() => ui.toast('Saved')));
      $('[data-ph="phRem"]', body)?.addEventListener('change', save);
      $('[data-ph="phAns"]', body)?.addEventListener('change', save);
      $('#phTest', body).addEventListener('click', async () => {
        await save();
        const r = await api.post('/api/phone/call', { message: 'This is a test call. If you can hear me, say something.' }).catch(e => ({ error: e.message }));
        ui.toast(r.error || 'Calling…', 4000);
        for (let i = 0; i < 30; i++) { await new Promise(res => setTimeout(res, 1500)); phState(); }
      });
    }
    if ($('#clSave', body)) {
      const cl = api.info?.ai?.cloud || {};
      $('#clModel', body).value = cl.model || 'claude-haiku-5-5';
      $('#clKey', body).placeholder = cl.key ? '•••••••• (saved)' : 'sk-ant-…';
      $('#clState', body).textContent = cl.on ? `on · ${cl.model}${cl.error ? ' · ' + cl.error : ''}` : 'off · local model';
      const saveCl = async test => {
        const key = $('#clKey', body).value.trim();
        const r = await api.post('/api/cloud', { key: key || undefined, on: $('[data-cl="clOn"]', body)?.checked, smart: $('[data-cl="clSmart"]', body)?.checked, model: $('#clModel', body).value, limit: $('#clLimit', body)?.value, test }).catch(e => ({ error: e.message }));
        $('#clKey', body).value = '';
        $('#clState', body).textContent = r.ok === false || r.error ? 'failed · ' + (r.error || '') : r.status?.on ? `on · ${r.status.model}${r.reply ? ' · test OK' : ''}` : 'off · local model';
        api.refreshInfo();
      };
      $('#clSave', body).addEventListener('click', () => saveCl(true));
      $('[data-cl="clOn"]', body)?.addEventListener('change', () => saveCl(false));
      $('[data-cl="clSmart"]', body)?.addEventListener('change', () => saveCl(false));
      $('#clModel', body).addEventListener('change', () => saveCl(false));
    }
    if ($('#ccInstall', body)) {
      const cc = async () => {
        const st = await api.get('/api/upgrade').catch(() => null); if (!st || !$('#ccState', body)) return;
        $('#ccState', body).textContent = st.busy ? `· working: ${st.busy.step}` : st.installed ? '· installed' : '· not installed';
        $('#ccInstall', body).hidden = st.installed;
        const L = st.last, R = st.retry, ago = t => new Date(t * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
        $('#ccLast', body).textContent = [L ? `Last upgrade (${ago(L.t)}): ${L.ok ? 'installed' : 'didn’t work'}${L.ok ? '' : ': ' + (L.say || '')}` : '',
          R ? `Waiting to try again at ${new Date(R.at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: “${(R.request || '').slice(0, 80)}”.` : ''].filter(Boolean).join(' ');
        $('#ccClear', body).hidden = !(st.busy && Date.now() / 1000 - st.busy.t > 900) && !R;
        $('#verList', body).innerHTML = (st.versions || []).slice().reverse().slice(0, 6).map(v => `<div class="row between mod-row"><span>${esc(v.note.replace(/^before: /, '') || 'earlier version')} <small class="muted">· ${new Date(v.t * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</small></span><button class="btn sm" data-ver="${esc(v.id)}">Go back to before this</button></div>`).join('');
      };
      cc();
      $('#ccInstall', body).addEventListener('click', async () => { await api.post('/api/upgrade', { action: 'install' }); ui.toast('Installer opened: sign in when it asks', 6000); });
      $('#ccSignin', body).addEventListener('click', () => api.post('/api/upgrade', { action: 'signin' }).then(r => r.error && ui.toast(r.error)));
      $('#ccTest', body).addEventListener('click', async () => {
        const out = $('#ccTestOut', body); out.innerHTML = '<p class="small muted">Testing: Claude Code, signing in (one tiny question) and a test start of ATLAS… (up to a few minutes)</p>';
        const r = await api.post('/api/upgrade', { action: 'test' }, { timeout: 420000 }).catch(e => ({ error: e.message }));
        out.innerHTML = r.error ? `<p class="small">${esc(r.error)}</p>` : checksHtml(r.steps) + `<p class="small">${r.ok ? 'Upgrades should work.' : 'The ✗ lines show what’s wrong.'}</p>`;
      });
      $('#ccClear', body).addEventListener('click', async () => { await api.post('/api/upgrade', { action: 'clear' }); ui.toast('Cleared'); cc(); });
      $('#verList', body).addEventListener('click', async e => {
        const id = e.target.dataset?.ver; if (!id) return;
        const r = await api.post('/api/upgrade', { action: 'undo', id }).catch(err => ({ error: err.message }));
        if (r.error) return ui.toast(r.error);
        ui.toast('Restoring and restarting…', 4000); A.mods?.restart();
      });
    }
    const modList = async () => {
      const box = $('#modList', body); if (!box) return;
      const v = await api.get('/api/mods').catch(() => null);
      const ms = v?.mods || [];
      box.innerHTML = ms.length ? ms.slice().reverse().map(m => `<div class="row between mod-row" data-id="${esc(m.id)}"><span>${esc(m.title)} <small class="muted">· ${m.kind === 'panel' ? 'panel' : 'style'}${m.error ? ' · error' : ''}</small></span>
        <span class="row gap"><input type="checkbox" class="switch" data-mod-on${m.on !== false ? ' checked' : ''}><button class="btn sm" data-mod-del>Delete</button></span></div>`).join('')
        + '<div class="row gap" style="margin-top:8px"><button class="btn sm" data-mod-undo>Undo last</button><button class="btn sm" data-mod-reset>All off</button></div>'
        : '<p class="empty">None.</p>';
    };
    modList();
    body.addEventListener('click', async e => {
      const row = e.target.closest('.mod-row');
      if (e.target.matches('[data-mod-del]') && row) await api.post('/api/mods', { action: 'remove', id: row.dataset.id });
      else if (e.target.matches('[data-mod-undo]')) await api.post('/api/mods', { action: 'undo' });
      else if (e.target.matches('[data-mod-reset]')) await api.post('/api/mods', { action: 'reset' });
      else return;
      A.mods?.refresh(); modList();
    });
    body.addEventListener('change', async e => {
      const row = e.target.closest('.mod-row');
      if (!e.target.matches('[data-mod-on]') || !row) return;
      await api.post('/api/mods', { action: 'toggle', id: row.dataset.id, on: e.target.checked });
      A.mods?.refresh();
    });
    $$('[data-d]', body).forEach(el => el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      const k = el.dataset.d;
      if (k === 'handsFree') { if (!A.setHandsFree(el.checked)) el.checked = false; return; }
      if (k === 'earClap') { api.post('/api/ear', { clap: el.checked }).then(() => ui.toast(el.checked ? 'Double-clap wakes ATLAS' : 'Double-clap off')).catch(() => { }); return; }
      if (k === 'alarmListen') { api.post('/api/ear', { alarm_listen: el.checked }).then(() => ui.toast(el.checked ? 'Listening for alarms' : 'Alarm listener off')).catch(() => { }); return; }
      if (k === 'wakeStrict') { api.post('/api/ear', { strict: el.checked }).then(() => ui.toast(el.checked ? 'Strict: only “Atlas” wakes it' : 'Sound-alikes count too')).catch(() => { }); return; }
      if (k === 'motion') { store.setDev('motion', el.checked ? 'reduced' : 'full'); A.setTheme(store.dev.theme); return; }
      if (k === 'display') { store.setDev('display', el.checked); A.applyDisplay?.(); return; }
      if (k === 'look') { store.setDev('look', el.checked ? 'film' : 'plain'); A.setTheme(store.dev.theme); return; }
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      store.setDev(k, v);
      if (k === 'rate') $('#rateV').textContent = v; if (k === 'pitch') $('#pitchV').textContent = v;
      if (k === 'speak' && !v) voice.stop();
    }));
    $$('[data-theme-pick]', body).forEach(b => b.addEventListener('click', () => { A.setTheme(b.dataset.themePick); $$('[data-theme-pick]', body).forEach(x => x.setAttribute('aria-pressed', String(x === b))); const n = $('#themeName', body); if (n) n.textContent = b.title; }));
    $('#pageUpd', body)?.addEventListener('click', () => { if (!A.pageUpdate?.(true)) ui.toast("Your PC isn't reachable right now."); });
    $('#lookSel', body)?.addEventListener('change', e => { store.setDev('look', e.target.value); A.setTheme(store.dev.theme); });
    $('#testVoice', body)?.addEventListener('click', () => { voice.unlock(); voice.speak(`Good ${new Date().getHours() < 12 ? 'morning' : 'evening'}${store.d.profile.hon === 'none' ? '' : ', ' + (store.d.profile.hon === 'name' ? store.d.profile.name : store.d.profile.hon)}. This is how I sound.`); });
    $('#tryVoice', body)?.addEventListener('click', () => {
      const p = store.d.profile, who = p.hon === 'none' ? '' : ', ' + (p.hon === 'name' ? p.name : p.hon);
      voice.tryVoice($('#neuralVoice', body).value, `Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}${who}. This is how I would sound.`);
    });
    $('#azSave', body)?.addEventListener('click', async () => {
      const key = $('#azKey', body).value.trim(), region = $('#azRegion', body).value.trim();
      $('#azState', body).textContent = 'testing…';
      const r = await api.post('/api/voice', { ...(key ? { azure_key: key } : {}), azure_region: region }, { timeout: 30000 }).catch(e => ({ error: e.message }));
      $('#azKey', body).value = '';
      $('#azState', body).textContent = r.test?.ok ? 'working' : 'failed: ' + (r.test?.error || r.error || '');
      if (r.test?.ok) { await api.refreshInfo(); openSettings(A, 'voice'); ui.toast('Natural voices added. Pick one and press Try.', 4000); }
    });
    $('#neuralVoice', body)?.addEventListener('change', async e => {
      try { await api.post('/api/voice', { id: e.target.value }); ui.toast('Voice changed. New voices download in the background.'); api.refreshInfo(); } catch { ui.toast("Couldn't change the voice"); }
    });
    $('#useLoc', body)?.addEventListener('click', async () => {
      store.update('profile', x => { x.lat = null; x.lon = null; x.city = ''; });
      const loc = await A.location({ ask: true });
      if (loc?.lat != null) { ui.toast(`Location set${loc.place ? ': ' + loc.place : ''}`); $('[data-p=city]', body).value = store.d.profile.city || ''; } else ui.toast('Location not available');
    });
    $('#openConnect', body)?.addEventListener('click', () => openConnect(A));
    $('#earPause', body)?.addEventListener('change', async e => {
      try { const st = await api.post('/api/ear', { pause: Number(e.target.value) }); if (api.info?.ear) api.info.ear.pause = st.pause; ui.toast('Saved'); }
      catch { ui.toast("Couldn't change that"); }
    });
    for (const [id, key] of [['#autostart', 'autostart'], ['#keepAwake', 'keep_awake']]) {
      $(id, body)?.addEventListener('change', async e => {
        try { const r = await api.post('/api/always', { [key]: e.target.checked }); e.target.checked = !!r[key]; ui.toast(r.ok ? 'Saved' : "That isn't available on this computer"); }
        catch { e.target.checked = !e.target.checked; ui.toast("Couldn't change that"); }
      });
    }
    $('#unpair', body)?.addEventListener('click', async () => { await api.post('/api/devices', { forget_all: true }).catch(() => { }); ui.toast('All phones unpaired'); });
    bindAi(body, A);
    bindHearing(body); bindPilot(body); bindMail(body); bindDiscord(body); bindExtras(body); bindStudio(body); bindSolo(body);
    $$('[data-learn]', body).forEach(el => el.addEventListener('change', () => store.update('profile', x => { x.learn = { ...(x.learn || {}), [el.dataset.learn]: el.checked }; })));
    let forgetArmed = false;
    $('#forgetLearning', body)?.addEventListener('click', async e => {
      if (!forgetArmed) { forgetArmed = true; e.target.textContent = 'Tap again to reset'; setTimeout(() => { forgetArmed = false; e.target.textContent = 'Reset what it has learned'; }, 4000); return; }
      try { await api.post('/api/growth/forget', { kind: 'all' }); ui.toast('Lessons, shortcuts and habits reset. Facts about you are kept in Brain.', 5000); store.pull(); } catch { ui.toast('That needs your PC'); }
    });
    editRoutines(body); editContacts(body); editApps(body);
    $('#notifyBtn', body)?.addEventListener('click', async () => { try { const r = await Notification.requestPermission(); ui.toast('Notifications: ' + r); } catch { ui.toast('Not available'); } });
    $('#exportBtn', body).addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ app: 'ATLAS', v: 1, exported: new Date().toISOString(), data: store.d }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `atlas-backup-${dayKey()}.json`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
    $('#importFile', body).addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        const data = j.data || j;
        let n = 0;
        for (const k of Object.keys(SHARED_DEFAULTS)) if (data[k] !== undefined) { store.set(k, data[k]); n++; }
        ui.toast(n ? 'Backup restored' : 'That file had no ATLAS data');
      } catch { ui.toast("That file isn't an ATLAS backup"); }
    });
    let armed = false;
    $('#resetBtn', body).addEventListener('click', e => {
      if (!armed) { armed = true; e.target.textContent = 'Tap again to erase'; setTimeout(() => { armed = false; e.target.textContent = 'Erase everything'; }, 4000); return; }
      for (const k of Object.keys(SHARED_DEFAULTS)) store.set(k, JSON.parse(JSON.stringify(SHARED_DEFAULTS[k])));
      api.post('/api/growth/forget', { kind: 'all', conversations: true }).catch(() => { });
      ui.toast('Everything erased'); ui.closeSheet();
    });
    if (section) body.querySelector('#s-' + section)?.scrollIntoView();
  });
}

const MB = { kokoro: 340, piper: 60 };
function voiceSection(vo, dev, sysVoices) {
  const all = vo.voices || [];
  const usable = all.filter(v => v.usable);
  const kokoroMissing = all.some(v => v.engine === 'kokoro' && !v.usable);
  const dl = Object.entries(vo.downloading || {});
  return `
    <label class="field"><span>Voice engine</span><select data-d="engine">${opt('auto', 'Automatic (the natural voice from my PC)', dev.engine)}${opt('neural', 'Always the voice from my PC', dev.engine)}${opt('system', "This device's built-in voice", dev.engine)}</select></label>
    ${vo.available ? `<div class="row gap" style="align-items:flex-end"><label class="field" style="flex:1"><span>ATLAS's voice</span><select id="neuralVoice">${usable.map(v => opt(v.id, v.label + (v.downloaded ? '' : v.engine === 'studio' ? ' (first use: a few minutes to make)' : ` (first use downloads about ${MB[v.engine] || 60} MB)`), vo.voice)).join('')}</select></label><button class="btn sm" id="tryVoice" style="margin-bottom:10px">Try</button></div>`
      : `<p class="note">${api.online ? 'The natural voice is not installed on your PC. Close ATLAS and run the start file again; it installs it.' : 'Connect to your PC to use its natural voice.'}</p>`}
    ${isHost ? studioBlock(vo) : ''}
    ${isHost && vo.azure?.set ? `<div class="grid2"><label class="field"><span>Natural online voices: Azure Speech key</span><input id="azKey" type="password" autocomplete="off" placeholder="${vo.azure?.set ? '•••••••• (saved)' : 'free tier key'}"></label><label class="field"><span>Azure region</span><input id="azRegion" autocomplete="off" spellcheck="false" placeholder="uksouth" value="${esc(vo.azure?.region || '')}"></label></div>
    <div class="row gap"><button class="btn sm" id="azSave" style="flex-shrink:0;white-space:nowrap">Save and test</button><span class="small muted" id="azState">${vo.azure?.set ? (vo.azure.error ? 'problem: ' + esc(vo.azure.error) : 'working') : ''}</span></div>` : ''}
    ${api.online && kokoroMissing ? '<p class="note">Kokoro voice not installed.</p>' : ''}
    ${dl.length ? `<p class="small muted">Downloading voice: ${dl.map(([k, v]) => `${esc(k)} ${v}%`).join(', ')}</p>` : ''}
    ${vo.error ? `<p class="note">Voice problem: ${esc(vo.error)}</p>` : ''}
    <label class="field"><span>Device voice (when the PC is off)</span><select data-d="sysVoice">${opt('', 'Automatic (British voice if available)', dev.sysVoice)}${sysVoices.map(v => opt(v.name, `${v.name} (${v.lang})`, dev.sysVoice)).join('')}</select></label>
    ${iOS ? '' : ''}`;
}
function earsLine(e) {
  if (!api.online) return 'Whisper runs on your PC; connect to it to use it.';
  if (!e || !e.available) return 'Whisper is not installed on your PC, so I use this device\'s speech recognition. Run the ATLAS start file again to add it.';
  if (e.error) return `Whisper couldn't start: ${esc(e.error)}`;
  if (e.loading) return 'Whisper is loading on your PC…';
  if (e.ready) return `Whisper is ready on your PC's ${e.device === 'cuda' ? 'graphics card' : 'processor'} (${esc(e.model || '')}${e.last_ms ? `, last heard in ${(e.last_ms / 1000).toFixed(1)} s` : ''}).`;
  return 'Whisper starts the first time you talk.';
}
function iphoneSection(info) {
  const origin = location.origin;
  const siri = !isHost && api.token ? `${api.url('') || origin}/api/siri?token=${encodeURIComponent(api.token)}&q=` : '';
  return `
    <ol class="steps">
      <li><b>Home Screen app</b> (works now): open ATLAS in Safari on your iPhone, tap Share, then <i>Add to Home Screen</i>.</li>
      <li><b>Real iPhone app with Siri</b> (free, through AltStore): adds "Hey Siri, ask ATLAS", reminders that ring when the app is closed, and turning your PC on. The steps are in READ ME FIRST, under "iPhone app".</li>
      <li><b>Siri without the app</b>: in Shortcuts, make a shortcut called "Ask ATLAS" with <i>Dictate Text</i>, then <i>Get Contents of URL</i> using your Siri link with the dictated text added to the end, then <i>Speak Text</i>.</li>
    </ol>
    ${siri ? `<div class="row gap wrap"><button class="btn sm" data-act="copy" data-text="${esc(siri)}">Copy my Siri link</button></div>` : `<p class="small muted">${isHost ? 'Open Settings on your paired phone to copy your personal Siri link.' : 'Pair this phone first to get your Siri link.'}</p>`}`;
}
function aiSection(ai) {
  if (!api.online) return '<p class="note">Your PC is not reachable, so the AI brain is offline. Built-in skills still work.</p>';
  const inst = ai.install || {};
  if (!ai.running) {
    if (inst.status && inst.status !== 'error') return `<p class="note">Installing the AI engine: ${esc(inst.status)}${inst.pct ? ` (${inst.pct}%)` : ''}…</p>`;
    if (!ai.installed) return isHost
      ? `<button class="btn primary" id="aiInstall">Install the AI engine (about 1 GB)</button>${inst.error ? `<p class="note">Last try failed: ${esc(inst.error)}</p>` : ''}`
      : '<p class="note">AI engine not installed on the PC.</p>';
    return '<p class="note">The AI engine is starting…</p>';
  }
  const rec = ai.recommended || [], sizes = ai.sizes || {}, models = (ai.models || []).filter(m => !/embed/i.test(m));
  const pulling = ai.pull?.status && !['success', 'error', ''].includes(ai.pull.status);
  const tps = ai.speed?.tokens_per_s, gpu = ai.loaded?.[ai.model]?.gpu_pct;
  const size = m => sizes[m] ? ` · ${sizes[m]} GB` : '';
  const choices = [...new Set([...rec, ...models])];
  return `<dl class="kv">
      <dt>Status</dt><dd>${ai.model ? 'Online' : pulling ? 'Downloading its brain' : 'No model yet'}</dd>
      <dt>Brain</dt><dd>${esc(ai.model || 'none')}${ai.tools ? ' · uses tools' : ''}${ai.vision ? ' · sees' : ''}</dd>
      <dt>Your PC</dt><dd>${esc(ai.hardware?.summary || '')}</dd>
      ${tps ? `<dt>Speed</dt><dd>about ${Math.round(tps * 0.75)} words a second${gpu != null ? ` · ${gpu >= 99 ? 'all on the graphics card' : gpu + '% on the graphics card'}` : ''}</dd>` : ''}
    </dl>
    ${pulling ? `<div class="bar" style="margin-top:10px"><i style="width:${ai.pull.pct || 0}%"></i></div><p class="small muted">Downloading ${esc(ai.pull.model)}: ${ai.pull.pct || 0}%</p>` : ''}
    ${ai.pull?.error ? `<p class="note">Last download failed: ${esc(ai.pull.error)}</p>` : ''}
    <label class="field"><span>Which brain</span><select id="aiModel">${opt('auto', `Automatic (best for this PC${rec[0] ? ': ' + rec[0] : ''})`, ai.configured)}${choices.map(m => opt(m, m + (models.includes(m) ? '' : ' (download' + size(m) + ')') + (rec[0] === m ? ' · recommended' : ''), ai.configured)).join('')}</select></label>
    
    <details><summary class="small">Advanced: any Ollama model</summary>
      <div class="row gap" style="align-items:end;margin-top:8px"><label class="field" style="flex:1;margin:0"><span>Model name</span><input id="pullName" placeholder="for example qwen3.5:9b"></label><button class="btn" id="pullBtn">Download and use</button></div>
    </details>`;
}
function bindAi(body, A) {
  $('#aiModel', body)?.addEventListener('change', async e => {
    try { const r = await api.post('/api/ai/model', { model: e.target.value }); ui.toast(r.ai?.models?.includes(r.ai?.target) ? 'Brain changed' : 'Downloading the new brain. I\'ll switch when it\'s ready.', 4000); api.refreshInfo(); }
    catch { ui.toast("Couldn't change the brain"); }
  });
  $('#pullBtn', body)?.addEventListener('click', async () => {
    const name = $('#pullName', body).value.trim();
    if (!name) return;
    try { await api.post('/api/ai/model', { model: name }); await api.post('/api/ai/pull', { model: name }); ui.toast('Downloading ' + name); api.refreshInfo(); } catch { ui.toast('Could not start the download'); }
  });
  $('#aiInstall', body)?.addEventListener('click', async e => {
    e.target.disabled = true; e.target.textContent = 'Installing…';
    try { await api.post('/api/ai/install', {}, { timeout: 15000 }); ui.toast('Installing the AI engine. Choose Yes if Windows asks.', 6000); } catch { ui.toast("Couldn't start the install"); e.target.disabled = false; }
  });
}

function editList(body, { mount, key, fields, empty, make, save }) {
  const host = $(mount, body);
  const draw = () => {
    const items = store.d[key] instanceof Array ? store.d[key] : Object.entries(store.d[key] || {}).map(([name, path]) => ({ id: name, name, path }));
    host.innerHTML = items.length ? items.map(it => `<div class="routine" data-id="${esc(it.id)}">${fields.map(([f, label, type]) => type === 'area'
      ? `<label class="field"><span>${esc(label)}</span><textarea data-f="${f}">${esc(Array.isArray(it[f]) ? it[f].join('\n') : it[f] || '')}</textarea></label>`
      : `<label class="field"><span>${esc(label)}</span><input data-f="${f}" value="${esc(it[f] || '')}"${type ? ` inputmode="${type}"` : ''}></label>`).join('')}
      <button class="btn sm danger" data-rm>Remove</button></div>`).join('') : `<p class="empty">${esc(empty)}</p>`;
    $$('.routine', host).forEach(card => {
      const id = card.dataset.id;
      $$('[data-f]', card).forEach(inp => inp.addEventListener('change', () => save(id, inp.dataset.f, inp.value)));
      card.querySelector('[data-rm]').addEventListener('click', () => { save(id, null); draw(); });
    });
  };
  draw();
  return { draw, add: () => { make(); draw(); } };
}
function editRoutines(body) {
  const ed = editList(body, {
    mount: '#routines', key: 'routines', empty: 'No routines.', fields: [['trigger', 'Trigger phrases (comma separated)'], ['say', 'ATLAS says'], ['steps', 'Then run these commands (one per line)', 'area']],
    make: () => store.update('routines', r => { r.push({ id: uid(), trigger: 'movie night', say: 'Enjoy the film{hon}.', steps: ['set a 2 hour timer called movie'] }); }),
    save: (id, f, v) => store.update('routines', r => f === null ? r.filter(x => x.id !== id) : r.map(x => x.id !== id ? x : { ...x, [f]: f === 'steps' ? v.split('\n').map(s => s.trim()).filter(Boolean) : v })),
  });
  $('#addRoutine', body).addEventListener('click', ed.add);
}
function editContacts(body) {
  const ed = editList(body, {
    mount: '#contacts', key: 'contacts', empty: 'None.', fields: [['name', 'Name'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email']],
    make: () => store.update('contacts', c => { c.push({ id: uid(), name: 'New contact', phone: '', email: '' }); }),
    save: (id, f, v) => store.update('contacts', c => f === null ? c.filter(x => x.id !== id) : c.map(x => x.id !== id ? x : { ...x, [f]: v.trim() })),
  });
  $('#addContact', body).addEventListener('click', ed.add);
}
function editApps(body) {
  const push = () => api.post('/api/config', { apps: store.d.apps || {} }).catch(() => { });
  const ed = editList(body, {
    mount: '#apps', key: 'apps', empty: 'Common apps like Spotify, Chrome, Steam and Discord already work.', fields: [['name', 'Name you say'], ['path', 'Program path or link']],
    make: () => store.update('apps', a => { a['my app'] = ''; }),
    save: (id, f, v) => {
      store.update('apps', a => {
        if (f === null) { delete a[id]; return; }
        if (f === 'name') { const val = a[id]; delete a[id]; a[v.trim().toLowerCase() || id] = val; } else a[id] = v.trim();
      });
      push();
      if (f === 'name') setTimeout(() => ed.draw(), 0);
    },
  });
  $('#addApp', body).addEventListener('click', ed.add);
}

export async function openConnect(A) {
  const info = await api.refreshInfo();
  if (!info?.local) return ui.openSheet('Connect phone', '<p>Open this on the computer that runs ATLAS to see the connection code.</p>');
  const ips = info.ips || [];
  if (!ips.length) return ui.openSheet('Connect phone', '<p class="note">No home network address found.</p>');
  const remote = info.remote || null;
  const ip = remote?.ip || ips[0];
  const setup = `http://${ip}:${info.http_port}/phone#pair=${info.pin}`;
  ui.openSheet('Connect your phone', `
    <div class="row gap wrap" style="align-items:flex-start;gap:20px">
      <div class="qr">${qrSvg(setup)}</div>
      <div style="flex:1;min-width:220px">
        <ol class="steps">
          <li>Put your phone on the same Wi-Fi as this computer.</li>
          <li>Point your phone's camera at the code and tap the link.</li>
          <li>Follow the steps on your phone. It takes about a minute.</li>
        </ol>
        
        <p style="margin:4px 0;overflow-wrap:anywhere"><b>${esc(setup.replace(/#.*/, ''))}</b></p>
        <p class="small muted" style="margin:10px 0 4px">Pairing code</p>
        <div class="code">${esc(info.pin)}</div>
      </div>
    </div>
    <h3>Use it away from home</h3>
    ${remote?.ip ? `<p class="note">Tailscale is on (${esc(remote.ip)}). The iPhone app switches to it by itself when you're out: open the app once at home first, and keep Tailscale switched on on the iPhone.</p>`
      : `<ol class="steps"><li>Install <b>Tailscale</b> on this computer and on your iPhone from <a href="https://tailscale.com/download" target="_blank" rel="noopener">tailscale.com/download</a>. It's free for personal use and needs no API key. Sign in on both with the same account (Apple, Google or Microsoft).</li><li>Restart ATLAS and open Connect phone again. Scan the new code with your iPhone and add that one to your Home Screen. It works at home and when you're out.</li></ol>${remote?.installed ? '<p class="small muted">Tailscale is installed but not signed in yet.</p>' : ''}`}
    ${info.os === 'Windows' ? '' : ''}
    ${ips.length > 1 ? `<p class="small muted">Other addresses for this computer: ${ips.slice(1).map(esc).join(', ')}</p>` : ''}
  `);
}

export function openPair(A) {
  ui.openSheet('Connect to your computer', `
    <p>Enter the 6-digit pairing code. You'll find it on your computer: open ATLAS, then Settings, then Connect phone.</p>
    <form id="pairForm" class="row gap" style="margin-top:12px"><input class="inp" id="pairPin" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="123456" autocomplete="one-time-code" style="font-size:24px;letter-spacing:.3em;text-align:center"><button class="btn primary">Pair</button></form>
    <p id="pairMsg" class="small muted"></p>`, body => {
    $('#pairForm', body).addEventListener('submit', async e => {
      e.preventDefault();
      const pin = $('#pairPin', body).value.trim();
      try { await api.pair(pin); ui.toast('Connected to your computer'); ui.closeSheet(); store.pull(true); }
      catch (err) { $('#pairMsg', body).textContent = err.code === 403 ? 'That code is not right. Check the code on your computer.' : err.code === 429 ? 'Too many tries. Wait 10 minutes.' : "Couldn't reach your computer."; }
    });
    setTimeout(() => $('#pairPin', body)?.focus(), 200);
  });
}


// ------------------------------------------------------------------ 3.6: hearing, PC control, email
function hearingBlock() {
  return `<div class="hear" id="hearBox">
    <div class="grid2">
      <label class="field"><span>Microphone</span><select id="earMic"><option value="">Automatic</option></select></label>
      <label class="field"><span>Headset</span><select id="earHeadset">${opt('auto', 'Work it out from the mic', '')}${opt('yes', "Yes: it can't hear ATLAS, so I can talk over it", '')}${opt('no', 'No: speakers (only "Atlas, stop" while it talks)', '')}</select></label>
    </div>
    <div class="hear-meter" aria-hidden="true"><i id="earBar"></i><b id="earTalk">voice</b></div>
    <p class="small muted" id="earInfo">…</p>
    <p class="small warn" id="earWarn" hidden></p>
    <div class="row gap wrap"><button class="btn sm" id="earScan">Find my mic</button><button class="btn sm" id="earTest">Test my hearing</button></div>
    <p class="small muted" id="earScanOut"></p>
    <h4 class="hear-h">What ATLAS heard <small class="muted">kept in memory only, never saved</small></h4>
    <ol class="heard" id="earTurns"><li class="muted">Nothing yet. Say "Atlas, what time is it?"</li></ol>
  </div>`;
}

const DID = { command: 'did it', wake: 'listening', stop: 'stopped talking', ignored: 'ignored', skipped: 'skipped', handled: 'did it', typed: 'typed it', noted: 'wrote it down', stopped: 'stopped', alarm: 'alarm heard', 'pressed Enter': 'pressed Enter' };
function turnRow(t) {
  const ago = Math.max(0, Math.round(Date.now() / 1000 - t.t));
  const when = ago < 60 ? `${ago}s ago` : `${Math.round(ago / 60)} min ago`;
  const did = DID[t.did] || t.did || '';
  const pick = t.picked_up === false ? ' · <b class="warn">the ATLAS window didn\'t pick it up</b>' : '';
  return `<li class="turn ${esc(t.did || '')}"><span class="tag">${esc(did)}</span> <q>${esc(t.heard || '…')}</q>
    <small class="muted">${esc(when)}${t.name ? ' · name heard by ' + esc(t.name) : ''}${t.why ? ' · ' + esc(t.why) : ''}${t.dur ? ' · ' + esc(t.dur) + ' s' : ''}${t.voice != null ? ` · voice ${Math.max(0, Math.round(t.voice * 100))}/100: ${t.voice >= 0.42 ? 'you' : 'not you'}` : ''}</small>${pick}</li>`;
}

function hearingInfo(st) {
  const bits = [];
  if (st.device) bits.push(`On “${st.device}”${st.mic_why ? ' (' + st.mic_why + ')' : ''}`);
  else if (st.error) bits.push(st.error);
  bits.push(st.vad === 'silero' ? 'neural speech detector' : st.vad ? 'basic speech detector' : '');
  if (st.whisper) bits.push(`Whisper ${st.whisper_model || ''} on the ${st.whisper_on === 'cuda' ? 'graphics card' : 'processor'}${st.stt_ms ? ' (' + st.stt_ms + ' ms)' : ''}${st.whisper_gpu_error ? ' because the graphics card failed: ' + st.whisper_gpu_error : ''}`);
  else bits.push('Whisper is still starting');
  if (st.detector === 'on') bits.push('quick name spotter on');
  const lv = st.levels || {};
  if (lv.voice_db != null) bits.push(`your voice ${Math.round(lv.voice_db)} dB, room ${lv.noise_db != null ? Math.round(lv.noise_db) : '?'} dB${lv.boost > 1.05 ? ', boosted ×' + lv.boost : ''}`);
  const s = st.selftest;
  if (s) bits.push(s.ok ? `self-test passed (heard “${s.heard}”)` : s.ok === false ? `self-test FAILED: ${s.why}${s.heard ? ' (heard “' + s.heard + '”)' : ''}` : `self-test: ${s.why}`);
  return bits.filter(Boolean).join(' · ');
}

function bindHearing(body) {
  const box = $('#hearBox', body); if (!box) return;
  const mics = async () => {
    const r = await api.get('/api/ear/mics').catch(() => null); if (!r || !$('#earMic', body)) return;
    $('#earMic', body).innerHTML = opt('', `Automatic${r.current && !r.wanted ? ' (now: ' + r.current + ')' : ''}`, r.wanted)
      + (r.mics || []).map(m => opt(m.label, m.label + (m.headset ? ' · headset' : '') + (m.default ? ' · Windows default' : ''), r.wanted)).join('');
    $('#earHeadset', body).value = r.headset || 'auto';
  };
  mics();
  $('#earMic', body).addEventListener('change', async e => {
    await api.post('/api/ear', { mic: e.target.value }).catch(() => { });
    ui.toast('Switching microphone…'); setTimeout(mics, 2500);
  });
  $('#earHeadset', body).addEventListener('change', e => api.post('/api/ear', { headset: e.target.value }).then(() => ui.toast('Saved')).catch(() => { }));
  $('#earScan', body).addEventListener('click', async e => {
    const out = $('#earScanOut', body), btn = e.target;
    btn.disabled = true; out.textContent = 'Listening on every mic: keep talking for 5 seconds (“Atlas, testing, one two three”)…';
    const r = await api.post('/api/ear', { scan: 1, seconds: 5 }, { timeout: 20000 }).catch(err => ({ error: err.message }));
    btn.disabled = false; if (!$('#earScanOut', body)) return;
    if (r.error) { out.textContent = r.error; return; }
    const top = (r.mics || []).filter(m => m.ok).slice(0, 4).map(m => `${m.label}: ${m.speech_s >= 0.5 ? 'heard you' + (m.level_db != null ? ' (' + Math.round(m.level_db) + ' dB)' : '') : m.got_audio ? 'nothing' : 'no sound at all'}`).join(' · ');
    out.textContent = r.best ? `${r.switched ? 'Switched to' : 'Best already in use:'} ${r.best}. ${top}` : `I didn't hear you on any microphone. Is it plugged in and not muted? ${top}`;
    mics();
  });
  $('#earTest', body).addEventListener('click', async () => {
    await api.post('/api/ear', { selftest: 1 }).catch(() => { });
    ui.toast('Testing: ATLAS says a sentence to itself and listens (no sound comes out)', 4000);
  });
  const tick = async () => {
    if (!document.body.contains(box)) return;
    const st = await api.get('/api/ear', { timeout: 3000 }).catch(() => null);
    if (st && document.body.contains(box)) {
      $('#earBar', body).style.width = Math.round(Math.max(0, Math.min(1, st.level || 0)) * 100) + '%';
      $('#earTalk', body).classList.toggle('on', (st.prob || 0) > 0.5);
      $('#earInfo', body).textContent = hearingInfo(st);
      const warn = (st.levels && st.levels.warning) || (st.quiet_for > 180 ? `I haven't heard anyone talk on “${st.device}” for ${Math.round(st.quiet_for / 60)} minutes. If that's not your mic, press Find my mic.` : '');
      $('#earWarn', body).hidden = !warn; $('#earWarn', body).textContent = warn || '';
      if (st.turns?.length) $('#earTurns', body).innerHTML = st.turns.map(turnRow).join('');
    }
    setTimeout(tick, 600);
  };
  tick();
}

function pilotSection() {
  const pl = api.info?.pilot || {};
  return `<h3 id="s-pilot">PC control</h3>
    <p class="small muted" style="margin:0 0 6px">ATLAS uses your mouse and keyboard to do things in any app or website: “join my Discord call”, “turn on dark mode in Spotify”. Move the mouse or say “stop” and it stops. It asks before sending, buying or deleting anything and never types passwords. Uses your Claude API key: roughly 1p to 15p a job.</p>
    ${tog('plOn', 'Let ATLAS use my mouse and keyboard', pl.enabled !== false, '', 'data-pl')}
    <label class="field"><span>Model for PC control</span><select id="plModel">${opt('claude-sonnet-5-5', 'Claude Sonnet 5.5 (most reliable)', pl.model || 'claude-sonnet-5-5')}${opt('claude-haiku-5-5', 'Claude Haiku 5.5 (cheaper, less reliable)', pl.model)}</select></label>
    <p class="small muted" id="plState">${esc(pl.why || (pl.recent?.[0] ? 'Last job: ' + pl.recent[0].goal + ' · ' + pl.recent[0].state + ' · £' + (pl.recent[0].cost_gbp || 0).toFixed(3) : 'Ready.'))}</p>`;
}

function bindPilot(body) {
  if (!$('#plModel', body)) return;
  const save = () => api.post('/api/pilot', { on: $('[data-pl="plOn"]', body).checked, model: $('#plModel', body).value })
    .then(st => { $('#plState', body).textContent = st.why || 'Saved.'; api.refreshInfo(); }).catch(() => ui.toast("Couldn't save that"));
  $('[data-pl="plOn"]', body).addEventListener('change', save);
  $('#plModel', body).addEventListener('change', save);
}

const PROV = [['gmail', 'Gmail'], ['icloud', 'iCloud Mail'], ['yahoo', 'Yahoo Mail'], ['outlook', 'Outlook / Hotmail'], ['other', 'Other (IMAP)']];
function mailSection() {
  const m = api.info?.mail || {};
  return `<h3 id="s-mail">Email</h3>
    <p class="small muted" style="margin:0 0 6px">“Atlas, any new emails?” · “read me the one from Sam” · “find the email about my order”. Read-only: nothing is marked read, moved or deleted.</p>
    <div class="grid2">
      <label class="field"><span>Email address</span><input id="mlAddr" type="email" autocomplete="off" spellcheck="false" value="${esc(m.address || '')}"></label>
      <label class="field"><span>Provider</span><select id="mlProv">${PROV.map(([v, l]) => opt(v, l, m.provider || 'gmail')).join('')}</select></label>
      <label class="field" id="mlPassF"><span>App password (not your normal password)</span><input id="mlPass" type="password" autocomplete="new-password" placeholder="${m.saved ? '•••••••• (saved)' : ''}"></label>
      <label class="field" id="mlHostF"><span>IMAP server</span><input id="mlHost" spellcheck="false" placeholder="imap.example.com" value="${esc(m.provider === 'other' ? m.host || '' : '')}"></label>
    </div>
    <p class="small muted" id="mlHelp"></p>
    <div class="row gap" style="margin-top:6px"><button class="btn sm" id="mlSave">Save and test</button><button class="btn sm" id="mlForget">Remove</button><span class="small muted" id="mlState">${esc(m.configured ? (m.by_screen ? 'reads it on screen' : m.unread != null ? m.unread + ' unread' : 'saved') : 'not set up')}</span></div>`;
}

function bindMail(body) {
  if (!$('#mlSave', body)) return;
  const help = {
    gmail: 'Gmail: turn on 2-Step Verification, then make an app password at myaccount.google.com/apppasswords and paste it here.',
    icloud: 'iCloud: appleid.apple.com > Sign-In and Security > App-Specific Passwords.',
    yahoo: 'Yahoo: Account info > Account security > Generate app password.',
    outlook: "Microsoft no longer lets any app read Outlook or Hotmail mail with a password, so ATLAS reads it on screen with PC control (slower). Just save your address.",
    other: "Your provider's IMAP server (it's in their help pages) and an app password.",
  };
  const show = () => {
    const pv = $('#mlProv', body).value;
    $('#mlHelp', body).textContent = help[pv] || '';
    $('#mlPassF', body).hidden = pv === 'outlook';
    $('#mlHostF', body).hidden = pv !== 'other';
  };
  show();
  $('#mlProv', body).addEventListener('change', show);
  $('#mlAddr', body).addEventListener('change', e => {
    const dom = (e.target.value.split('@')[1] || '').toLowerCase();
    const pv = /gmail|googlemail/.test(dom) ? 'gmail' : /icloud|me\.com|mac\.com/.test(dom) ? 'icloud' : /yahoo|ymail/.test(dom) ? 'yahoo' : /outlook|hotmail|live\.|msn\./.test(dom) ? 'outlook' : null;
    if (pv) { $('#mlProv', body).value = pv; show(); }
  });
  $('#mlSave', body).addEventListener('click', async () => {
    $('#mlState', body).textContent = 'testing…';
    const pass = $('#mlPass', body).value.trim();
    const r = await api.post('/api/mail', { address: $('#mlAddr', body).value.trim(), provider: $('#mlProv', body).value, host: $('#mlHost', body).value.trim(),
      ...(pass ? { password: pass } : {}), test: true }, { timeout: 40000 }).catch(e => ({ ok: false, error: e.message }));
    $('#mlPass', body).value = '';
    if (!$('#mlState', body)) return;
    $('#mlState', body).textContent = r.ok === false ? 'failed: ' + (r.error || '') : r.status?.by_screen ? 'saved: reads it on screen' : r.unread != null ? `working · ${r.unread} unread` : 'saved';
    if (r.status?.saved) $('#mlPass', body).placeholder = '•••••••• (saved)';
    api.refreshInfo();
  });
  $('#mlForget', body).addEventListener('click', async () => {
    await api.post('/api/mail', { forget: true }).catch(() => { });
    $('#mlAddr', body).value = ''; $('#mlPass', body).placeholder = ''; $('#mlState', body).textContent = 'removed';
    api.refreshInfo();
  });
}


// ------------------------------------------------------------------ 3.7: heads-ups, personality, calendars, photos, backups
function extrasSection() {
  return `<div id="xBox">
    <h3 id="s-personality">Personality</h3>
    <div class="grid2">
      <label class="field"><span>Tone</span><select id="xStyle">${opt('serious', 'Serious', '')}${opt('balanced', 'Balanced', '')}${opt('banter', 'More banter', '')}</select></label>
      <label class="field"><span>How much it says</span><select id="xLen">${opt('brief', 'Brief', '')}${opt('normal', 'Normal', '')}${opt('chatty', 'Chatty', '')}</select></label>
    </div>
    <h3 id="s-heads">Heads-ups</h3>
    ${tog('heads_mail', 'New emails and parcel updates', true, '', 'data-x')}
    ${tog('heads_downloads', 'Finished downloads (browser and Steam)', true, '', 'data-x')}
    ${tog('heads_football', 'Goals and results for my team, live', true, '', 'data-x')}
    ${tog('heads_driver', 'Remind me when my graphics driver is old', true, '', 'data-x')}
    ${tog('heads_rain', 'Rain on the way in the next hour', true, '', 'data-x')}
    ${tog('heads_trains', 'Problems on my usual lines (weekday mornings and evenings)', true, '', 'data-x')}
    ${tog('heads_leave', 'When to leave for things in my calendar (live TfL times)', true, '', 'data-x')}
    ${tog('heads_birthdays', 'Birthdays coming up (a week before, the day before, on the day)', true, '', 'data-x')}
    ${tog('heads_welcome', 'Catch me up when I come back to the PC after a few hours', true, '', 'data-x')}
    ${tog('ideas_on', 'Think up new features for itself and suggest them', true, '', 'data-x')}
    ${tog('ideas_auto', 'Build its own ideas without asking (when you’re not busy; it restarts for a few seconds each time; “undo the last upgrade” removes one)', false, '', 'data-x')}
    <label class="field"><span>New ideas a day</span><select id="xIdeasN">${[1, 2, 3, 5, 10].map(n => `<option value="${n}">${n}</option>`).join('')}</select></label>
    ${tog('game_boost', 'Game boost: while you play, ATLAS’s AI and studio voice step off the graphics card (the standard voice speaks meanwhile)', true, '', 'data-x')}
    ${tog('discord_afk', 'Tell my Discord call when I go AFK, and when I’m back', true, '', 'data-x')}
    ${tog('habits_nudge', 'An evening nudge when a habit streak is on the line', true, '', 'data-x')}
    ${tog('free_games_heads', 'Tell me when new games go free on Epic', true, '', 'data-x')}
    ${tog('free_games_discord', 'Post the free games in my Discord server too', false, '', 'data-x')}
    ${tog('wrapped_sunday', 'My week, wrapped, on Sunday evenings', true, '', 'data-x')}
    ${tog('low_battery_alerts', 'Tell me when my Bluetooth headphones, controller or mouse drop under 15%', true, '', 'data-x')}
    ${tog('memories_morning', 'Photo memories: tell me in the morning if I took photos on this day in earlier years (needs photo search)', true, '', 'data-x')}
    ${tog('clip_history', 'Remember the last 25 things I copy on the PC (in memory only; passwords are left out)', true, '', 'data-x')}
    <label class="field"><span>Wallpaper of the day</span><select id="xWall">${opt('', 'Off (keep my own)', '')}${opt('photo', 'Bing’s photo of the day', '')}${opt('space', 'NASA’s space picture of the day', '')}</select></label>
    <h3 id="s-guestwifi">Guest Wi-Fi</h3>
    <p class="small muted" style="margin:0 0 6px">“Show the Wi-Fi for guests” puts a QR code on the screen that guests scan to join. ATLAS reads your Wi-Fi from Windows; if your PC is on a cable, type it here (kept only on this PC, never sent anywhere).</p>
    <div class="grid2">
      <label class="field"><span>Wi-Fi name</span><input id="xWifiName" spellcheck="false" autocomplete="off"></label>
      <label class="field"><span>Wi-Fi password</span><input id="xWifiPass" type="password" spellcheck="false" autocomplete="new-password"></label>
    </div>
    <label class="field"><span>My usual lines (one per line, e.g. southeastern, northern, district)</span><textarea id="xLines" rows="2" spellcheck="false"></textarea></label>
    <h3 id="s-docs">Your documents</h3>
    <p class="small muted" style="margin:0 0 6px">“Find the letter from the council” or “what does my tenancy say about notice?” ATLAS reads Word, PowerPoint, Excel, text and PDF files while the PC is idle. Empty = Documents, Desktop and Downloads.</p>
    <label class="field"><span>Folders to read (one per line)</span><textarea id="xDocDirs" rows="2" spellcheck="false"></textarea></label>
    <p class="small muted" id="xDocState"></p>
    <label class="field"><span>“Clip that” uses</span><select id="xClip">${opt('auto', 'Work it out (NVIDIA if there is one)', '')}${opt('nvidia', 'NVIDIA Instant Replay (Alt+F10)', '')}${opt('xbox', 'Xbox Game Bar (Win+Alt+G)', '')}</select></label>
    <h3 id="s-cals">Your calendars</h3>
    <p class="small muted" style="margin:0 0 6px">Paste each calendar's private iCal link, one per line. Google: calendar settings > Integrate calendar > Secret address in iCal format. iCloud: share the calendar as a Public Calendar. Outlook: Settings > Calendar > Shared calendars > Publish.</p>
    <label class="field"><textarea id="xCals" rows="3" spellcheck="false" placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"></textarea></label>
    <div class="row gap"><button class="btn sm" id="xCalSave">Save and check</button><span class="small muted" id="xCalState"></span></div>
    <h3 id="s-photos">Photo search</h3>
    <p class="small muted" style="margin:0 0 6px">“Find photos of the dog from last summer.” While the PC is idle, the AI looks at each photo once and notes what's in it. With Claude as the brain a small copy of each photo is sent to Claude for that (about 4p per thousand photos); otherwise your local model does it.</p>
    ${tog('photo_search', 'Search my photos by what is in them', false, '', 'data-x')}
    <label class="field"><span>Photo folders (one per line; empty = Pictures)</span><textarea id="xPhotoDirs" rows="2" spellcheck="false"></textarea></label>
    <p class="small muted" id="xPhotoState"></p>
    <h3 id="s-backup">Backups</h3>
    <label class="field"><span>Folders to back up (one per line)</span><textarea id="xBkDirs" rows="3" spellcheck="false" placeholder="C:\\Users\\Joe\\Documents"></textarea></label>
    <label class="field"><span>Back up to (another drive, or your OneDrive / Google Drive folder)</span><input id="xBkDest" spellcheck="false" placeholder="D:\\Backups"></label>
    ${tog('backup_on', 'Every night at 3am (or as soon as the PC is on after that)', true, '', 'data-x')}
    <div class="row gap"><button class="btn sm" id="xBkSave">Save</button><button class="btn sm" id="xBkNow">Back up now</button><span class="small muted" id="xBkState"></span></div>
  </div>`;
}

function bindExtras(body) {
  const box = $('#xBox', body); if (!box) return;
  const show = r => {
    if (!r || !document.body.contains(box)) return;
    const st = r.settings || {};
    $('#xStyle', body).value = st.persona_style || 'balanced'; $('#xLen', body).value = st.persona_length || 'normal';
    $('#xClip', body).value = st.clip_with || 'auto';
    if (document.activeElement !== $('#xWall', body)) $('#xWall', body).value = st.wallpaper_daily || '';
    if (document.activeElement !== $('#xWifiName', body)) $('#xWifiName', body).value = st.guest_wifi_name || '';
    if (document.activeElement !== $('#xWifiPass', body)) $('#xWifiPass', body).value = st.guest_wifi_password || '';
    for (const k of ['heads_mail', 'heads_downloads', 'heads_football', 'heads_driver', 'heads_rain', 'heads_trains', 'heads_leave', 'heads_birthdays', 'heads_welcome', 'ideas_on', 'ideas_auto', 'game_boost', 'discord_afk', 'habits_nudge', 'free_games_heads', 'free_games_discord', 'wrapped_sunday', 'photo_search', 'backup_on', 'low_battery_alerts', 'memories_morning', 'clip_history']) {
      const el = $(`[data-x="${k}"]`, body); if (el) el.checked = st[k] !== false && !(['photo_search', 'ideas_auto', 'free_games_discord'].includes(k) && st[k] !== true);
    }
    if (document.activeElement !== $('#xCals', body)) $('#xCals', body).value = (st.calendar_urls || []).join('\n');
    if (document.activeElement !== $('#xPhotoDirs', body)) $('#xPhotoDirs', body).value = (st.photo_folders || []).join('\n');
    if (document.activeElement !== $('#xBkDirs', body)) $('#xBkDirs', body).value = (st.backup_folders || []).join('\n');
    if (document.activeElement !== $('#xBkDest', body)) $('#xBkDest', body).value = st.backup_dest || '';
    if (document.activeElement !== $('#xLines', body)) $('#xLines', body).value = (st.commute_lines || []).join('\n');
    if (document.activeElement !== $('#xIdeasN', body)) $('#xIdeasN', body).value = String(st.ideas_per_day || 5);
    if (document.activeElement !== $('#xDocDirs', body)) $('#xDocDirs', body).value = (st.doc_folders || []).join('\n');
    const d = r.docs || {};
    $('#xDocState', body).textContent = d.documents != null ? `${d.documents} documents read${d.pdf === false ? ' · PDFs need the PDF reader (run Start ATLAS again to add it)' : ''}` : '';
    const c = r.calendars || {};
    $('#xCalState', body).textContent = c.calendars ? `${c.events} events from ${c.calendars} calendar${c.calendars > 1 ? 's' : ''}${Object.keys(c.errors || {}).length ? ' · ' + Object.values(c.errors)[0] : ''}` : 'none yet';
    const p = r.photos || {};
    $('#xPhotoState', body).textContent = p.on ? `${p.described} photos described${p.waiting ? ', ' + p.waiting + ' to go (while the PC is idle)' : ''} · ${(p.folders || []).join(', ')}` : '';
    const b = r.backups || {};
    $('#xBkState', body).textContent = b.running ? 'backing up… ' + (b.progress || '') : b.why ? b.why : b.result ? (b.result.ok ? `last: ${new Date(b.last * 1000).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}, ${b.result.copied} copied${b.result.failed ? ', ' + b.result.failed + ' failed' : ''}` : 'last backup failed: ' + (b.result.error || '')) : 'not run yet';
  };
  const post = (b, msg) => api.post('/api/extras', b, { timeout: 40000 }).then(r => { show(r); if (msg) ui.toast(msg); }).catch(() => ui.toast("Couldn't save that"));
  api.get('/api/extras').then(show).catch(() => { });
  $('#xStyle', body).addEventListener('change', e => post({ persona_style: e.target.value }, 'Saved'));
  $('#xLen', body).addEventListener('change', e => post({ persona_length: e.target.value }, 'Saved'));
  $('#xClip', body).addEventListener('change', e => post({ clip_with: e.target.value }, 'Saved'));
  $('#xWall', body).addEventListener('change', e => post({ wallpaper_daily: e.target.value }, e.target.value ? 'A new wallpaper every morning' : 'Wallpaper of the day off'));
  $('#xWifiName', body).addEventListener('change', e => post({ guest_wifi_name: e.target.value.trim() }, 'Saved'));
  $('#xWifiPass', body).addEventListener('change', e => post({ guest_wifi_password: e.target.value }, 'Saved'));
  $$('[data-x]', body).forEach(el => el.addEventListener('change', () => post({ [el.dataset.x]: el.checked })));
  $('#xCalSave', body).addEventListener('click', () => { $('#xCalState', body).textContent = 'checking…'; post({ calendar_urls: $('#xCals', body).value }); });
  $('#xPhotoDirs', body).addEventListener('change', e => post({ photo_folders: e.target.value }, 'Saved'));
  $('#xLines', body).addEventListener('change', e => post({ commute_lines: e.target.value }, 'Saved'));
  $('#xIdeasN', body).addEventListener('change', e => post({ ideas_per_day: Number(e.target.value) }, 'Saved'));
  $('#xDocDirs', body).addEventListener('change', e => post({ doc_folders: e.target.value }, 'Saved'));
  $('#xBkSave', body).addEventListener('click', () => post({ backup_folders: $('#xBkDirs', body).value, backup_dest: $('#xBkDest', body).value.trim() }, 'Saved'));
  $('#xBkNow', body).addEventListener('click', () => post({ backup_folders: $('#xBkDirs', body).value, backup_dest: $('#xBkDest', body).value.trim(), backup_now: true }, 'Backing up'));
  const tick = () => { if (!document.body.contains(box)) return; api.get('/api/extras').then(show).catch(() => { }); setTimeout(tick, 5000); };
  setTimeout(tick, 5000);
}


// ------------------------------------------------------------------ 3.8: ATLAS in your Discord calls
function discordSection() {
  return `<div id="dcBox"><h3 id="s-discordbot">Discord bot</h3>
    <p class="small muted" style="margin:0 0 6px">ATLAS joins your voice calls as its own member: anyone in the call can say “Atlas, …” and it answers out loud. Friends only get harmless things (search, weather, scores, maths); only you can make it use your PC, email or calendar.</p>
    <ol class="small muted dc-steps">
      <li>Go to <b>discord.com/developers/applications</b> &gt; New Application &gt; call it ATLAS.</li>
      <li>Bot (on the left) &gt; Reset Token &gt; Copy, and paste it here. It stays on this PC; don't give it to anyone.</li>
      <li>Save, then press <b>Add ATLAS to a server</b> and choose your server.</li>
      <li>Join a voice channel and say “Atlas, join my call” (or type /join in Discord).</li>
    </ol>
    <label class="field"><span>Bot token (stays on this PC)</span><input id="dcToken" type="password" autocomplete="new-password" spellcheck="false" placeholder="Bot token"></label>
    <div class="row gap" style="margin:6px 0 4px"><button class="btn sm" id="dcSave">Save</button><button class="btn sm" id="dcForget">Remove</button></div>
    ${tog('discord_on', 'Discord bot on', true, '', 'data-dc')}
    ${tog('discord_follow', 'Join my calls by itself when I join a voice channel', false, '', 'data-dc')}
    ${tog('discord_hear', 'Friends can talk to ATLAS too: it hears the call through your PC’s speakers or headset, so they just say “Atlas, …” (Windows). Typing /ask or @ATLAS always works.', false, '', 'data-dc')}
    ${tog('discord_guests', 'Answer my friends as well. Off: only you, in calls and in chat (or say “only listen to me” / “listen to everyone”)', true, '', 'data-dc')}
    ${tog('discord_read', 'Read text channels, for “catch me up on the server” (first switch on Message Content Intent: discord.com/developers > your app > Bot)', false, '', 'data-dc')}
    <p class="small muted" style="margin:0 0 6px">For game nights and posting, press “Add ATLAS to a server” again once and accept: it asks for the new permissions.</p>
    <p class="small" id="dcState">…</p>
    <p class="small muted" id="dcHear"></p>
    <label class="field" id="dcSpkBox" hidden><span>Speakers Discord plays the call on (ATLAS listens there for friends)</span><select id="dcSpk"></select></label>
    <div class="row gap wrap"><a class="btn sm primary" id="dcInvite" href="#" target="_blank" rel="noopener" hidden>Add ATLAS to a server</a><button class="btn sm" id="dcJoin">Join my call</button><button class="btn sm" id="dcLeave">Leave the call</button><button class="btn sm" id="dcTest">Test the call</button><button class="btn sm" id="dcFix">Fix: rejoin</button></div>
    <div id="dcTestOut"></div>
    <details class="small" id="dcHeardBox"><summary>What ATLAS heard in the call</summary><div id="dcHeard" class="muted"></div></details></div>`;
}

// a list of checks: ✓ / ✗ and what was found (the Discord and upgrade tests)
export function checksHtml(items) {
  return `<ul class="checks">${(items || []).map(x => `<li class="${x.ok ? 'ok' : 'bad'}"><b>${x.ok ? '✓' : '✗'} ${esc(x.step)}</b>${x.detail ? ` <span class="muted">${esc(x.detail)}</span>` : ''}</li>`).join('')}</ul>`;
}

function bindDiscord(body) {
  const box = $('#dcBox', body); if (!box) return;
  const show = st => {
    if (!st || !document.body.contains(box)) return;
    $('#dcToken', body).placeholder = st.token_saved ? '•••••••• (saved)' : 'Bot token';
    $('[data-dc="discord_on"]', body).checked = st.on !== false; $('[data-dc="discord_follow"]', body).checked = !!st.follow; $('[data-dc="discord_hear"]', body).checked = !!st.hear; $('[data-dc="discord_read"]', body).checked = !!st.read; $('[data-dc="discord_guests"]', body).checked = st.guests !== false;
    const words = { off: st.token_saved ? 'Off.' : 'Not set up yet.', 'not installed': 'Its parts are installing: they are ready after ATLAS restarts.', starting: 'Connecting to Discord…',
      ready: `Connected as ${st.bot || 'ATLAS'}${st.servers?.length ? ' in ' + st.servers.join(', ') : ' (not in any server yet: add it)'}.`,
      'in call': `In ${st.channel || 'a call'} with ${(st.people || []).join(', ') || 'nobody'}.`, error: st.error || 'Something went wrong.' };
    $('#dcState', body).textContent = (words[st.state] || st.state) + (st.talk_only && st.state === 'in call' ? ' Talking only: hearing the call failed, but your own requests still work.' : '')
      + (st.state === 'in call' && st.crypto ? (st.crypto.ready ? ' Call encryption: working.' : " Call encryption: NOT working (nobody can hear ATLAS).") : '')
      + (st.problem ? ' Last problem: ' + st.problem : '');
    $('#dcInvite', body).hidden = !st.invite; if (st.invite) $('#dcInvite', body).href = st.invite;
    $('#dcJoin', body).disabled = !['ready', 'in call'].includes(st.state); $('#dcLeave', body).disabled = st.state !== 'in call';
    $('#dcFix', body).disabled = st.state !== 'in call'; $('#dcTest', body).disabled = !['ready', 'in call'].includes(st.state);
    const sp = st.speakers || {}, n = st.stats || {};
    $('#dcHear', body).textContent = st.state !== 'in call' ? '' : [
      `Your requests: ${st.owner_route || '…'}.`,
      st.hear ? (sp.on ? `Friends: heard through ${sp.device || 'the PC speakers'}${sp.heard_s_ago != null ? ` (sound ${sp.heard_s_ago}s ago)` : ' (no sound yet)'}.` : sp.available ? 'Friends: not listening yet.' : 'Friends: heard through Discord itself.') : 'Friends: off (switch on above).',
      `Heard ${n.turns || 0} things, ${n.named || 0} with “Atlas”, answered ${n.answered || 0}${n.gave_up ? `, gave up on ${n.gave_up}` : ''}${n.no_whisper ? `, ${n.no_whisper} before speech recognition was ready` : ''}.`,
      st.asking ? `Working on “${st.asking.text}” for ${st.asking.for_s}s.` : '',
      (st.own_voice || []).length ? `Its voice reaching the call: ${(st.own_voice || []).map(o => o.heard ? 'yes' : 'no').join(', ')}.` : '',
      st.healed ? `Rejoined ${st.healed} time(s) this hour to fix the call.` : ''].filter(Boolean).join(' ');
    $('#dcHeard', body).innerHTML = (st.turns || []).slice().reverse().map(t => `<div>${new Date(t.t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${esc(t.who)}: “${esc(t.heard || '…')}” → ${esc(t.did)}${t.why ? ' (' + esc(t.why) + ')' : ''}</div>`).join('') || 'Nothing yet.';
    if (st.all_speakers && !$('#dcSpk', body).dataset.filled) {
      $('#dcSpk', body).dataset.filled = '1';
      $('#dcSpk', body).innerHTML = `<option value="">Find them by itself (or Windows’ default)</option>` + st.all_speakers.map(n2 => `<option value="${esc(n2)}">${esc(n2)}</option>`).join('');
      $('#dcSpk', body).value = st.loopback || '';
      $('#dcSpkBox', body).hidden = !st.all_speakers.length;
    }
  };
  const get = (extra = '') => api.get('/api/discord' + extra).then(show).catch(() => { });
  get('?speakers=1');
  $('#dcSpk', body).addEventListener('change', async e => { show(await api.post('/api/discord', { loopback: e.target.value }).catch(() => null)); ui.toast('Saved'); });
  $('#dcTest', body).addEventListener('click', async () => {
    const out = $('#dcTestOut', body); out.innerHTML = '<p class="small muted">Testing: ATLAS says “Atlas, what time is it?” to itself, answers it, and speaks in the call… (up to a minute)</p>';
    const r = await api.post('/api/discord', { test: true }, { timeout: 120000 }).catch(e => ({ error: e.message }));
    out.innerHTML = r.error ? `<p class="small">${esc(r.error)}</p>` : checksHtml(r.steps) + `<p class="small">${r.ok ? 'Everything works.' : 'The ✗ lines show what’s wrong.'}</p>`;
    if (r.status) show(r.status);
  });
  $('#dcFix', body).addEventListener('click', async () => { ui.toast('Rejoining the call…', 4000); const r = await api.post('/api/discord', { fix: true }, { timeout: 100000 }).catch(e => ({ error: e.message })); if (r.error) ui.toast(r.error); if (r.status) show(r.status); });
  $('#dcSave', body).addEventListener('click', async () => {
    const t = $('#dcToken', body).value.trim(); if (!t) return ui.toast('Paste the bot token first');
    $('#dcState', body).textContent = 'Connecting to Discord…';
    show(await api.post('/api/discord', { token: t }).catch(() => null)); $('#dcToken', body).value = '';
    setTimeout(get, 4000);
  });
  $('#dcForget', body).addEventListener('click', async () => { show(await api.post('/api/discord', { forget: true }).catch(() => null)); });
  $$('[data-dc]', body).forEach(el => el.addEventListener('change', async () => { show(await api.post('/api/discord', { [el.dataset.dc.replace('discord_', '')]: el.checked }).catch(() => null)); setTimeout(get, 3000); }));
  $('#dcJoin', body).addEventListener('click', async () => { const r = await api.post('/api/discord', { join: true }, { timeout: 30000 }).catch(e => ({ error: e.message })); if (r.error) ui.toast(r.error, 5000); show(r.status); });
  $('#dcLeave', body).addEventListener('click', async () => { const r = await api.post('/api/discord', { leave: true }).catch(e => ({ error: e.message })); show(r.status); });
  const tick = () => { if (!document.body.contains(box)) return; get(); setTimeout(tick, 4000); };
  setTimeout(tick, 4000);
}


// ------------------------------------------------------------------ 3.9: ATLAS's own studio voice and pronunciations
function studioBlock(vo) {
  const st = vo.studio || {};
  const line = !st.installed ? "ATLAS's studio voice installs the next time ATLAS starts (it needs an NVIDIA graphics card)."
    : st.gpu === false ? "ATLAS's studio voice needs an NVIDIA graphics card; the Kokoro voice is used instead."
    : st.busy ? (st.step || 'Making the voice') + '…'
    : st.error ? st.error
    : (vo.voice || '').startsWith('studio:') && vo.ready ? "ATLAS's studio voice is ready." : '';
  const lex = Object.entries(vo.pronounce || {});
  return `<div id="studioBox">
    ${line ? `<p class="small muted" id="studioState">${esc(line)}</p>` : '<p class="small muted" id="studioState"></p>'}
    ${st.installed ? `<label class="field"><span>Describe a new voice (age, accent, tone, pace). It's designed from scratch, never copied from a real person.</span><textarea id="vDesign" rows="2" placeholder="e.g. A man in his forties, deep and calm, refined British accent, unhurried, quietly witty">${esc(st.design || '')}</textarea></label>
    <div class="row gap wrap" style="margin:4px 0 10px"><button class="btn sm" id="vDesignGo">Design this voice</button><button class="btn sm" id="vRedesign" title="Make the chosen studio voice again: each design comes out a little different">Remake current voice</button></div>` : ''}
    <label class="field"><span>Pronunciations (how ATLAS says names it gets wrong)</span></label>
    <div id="lexList">${lex.map(([w, say]) => `<div class="row gap lex-row" data-w="${esc(w)}"><span style="flex:1">${esc(w)} → <i>${esc(say)}</i></span><button class="btn sm" data-lex-try>Try</button><button class="btn sm" data-lex-del>Remove</button></div>`).join('') || '<p class="small muted">Chislehurst and other tricky UK place names are built in. Add your own: the word, then how it sounds (e.g. Chizzle-hurst).</p>'}</div>
    <div class="row gap"><input id="lexWord" placeholder="Word, e.g. Chislehurst" style="flex:1"><input id="lexSay" placeholder="Say it like, e.g. Chizzle-hurst" style="flex:1"><button class="btn sm" id="lexAdd">Add</button></div>
  </div>`;
}

export function bindStudio(body) {
  const box = $('#studioBox', body); if (!box) return;
  const refresh = async () => { await api.refreshInfo?.(); };
  $('#vDesignGo', body)?.addEventListener('click', async () => {
    const d = $('#vDesign', body).value.trim(); if (!d) return ui.toast('Describe the voice first');
    const r = await api.post('/api/voice', { design: d }).catch(e => ({ error: e.message }));
    if (r.error) return ui.toast(r.error, 6000);
    $('#studioState', body).textContent = 'Designing the new voice… The current voice speaks until it is ready.'; refresh();
  });
  $('#vRedesign', body)?.addEventListener('click', async () => {
    const cur = ($('#neuralVoice', body)?.value || 'studio:atlas');
    if (!cur.startsWith('studio:')) return ui.toast('Pick one of the studio voices first');
    const r = await api.post('/api/voice', { redesign: cur.split(':')[1] }).catch(e => ({ error: e.message }));
    if (r.error) return ui.toast(r.error, 6000);
    $('#studioState', body).textContent = 'Remaking the voice…';
  });
  $('#lexAdd', body)?.addEventListener('click', async () => {
    const w = $('#lexWord', body).value.trim(), say = $('#lexSay', body).value.trim();
    if (!w || !say) return ui.toast('Type the word and how it sounds');
    store.update('pronounce', x => { const o = { ...(x || {}) }; o[w] = say; return o; });
    await api.post('/api/voice', { pronounce: { [w]: say } }).catch(() => { });
    voice.speak(w); ui.toast(`I'll say ${w} like that now`);
  });
  box.addEventListener('click', async e => {
    const row = e.target.closest('.lex-row'); if (!row) return;
    const w = row.dataset.w;
    if (e.target.matches('[data-lex-try]')) voice.speak(w);
    if (e.target.matches('[data-lex-del]')) { store.update('pronounce', x => { const o = { ...(x || {}) }; delete o[w]; return o; }); await api.post('/api/voice', { unpronounce: w }).catch(() => { }); row.remove(); }
  });
  const tick = async () => {
    if (!document.body.contains(box)) return;
    const v = await api.get('/api/info').catch(() => null);
    const st = v?.voice?.studio; const el = $('#studioState', body);
    if (st && el) el.textContent = st.busy ? (st.step || 'Making the voice') + '…' : st.error ? st.error : (v.voice.voice || '').startsWith('studio:') && v.voice.ready ? "ATLAS's studio voice is ready." : el.textContent;
    setTimeout(tick, 4000);
  };
  setTimeout(tick, 4000);
}


// ------------------------------------------------------------------ the phone on its own (PC off)
function soloBlock() {
  const st = solo.settings();
  const line = !solo.on() ? 'Off: with the PC off, I can only do the basics on this phone.'
    : st.key ? `Ready: with the PC off, this phone asks Claude itself (${st.n && st.day === new Date().toDateString() ? st.n + ' questions today' : 'nothing asked today'}).`
    : "Waiting for the Claude key: add it on your PC (Settings > AI brain), then open ATLAS here while the PC is on.";
  return `<div id="soloBox">${tog('soloOn', 'When the PC is off, answer from this phone (Claude)', solo.on(), '', 'data-solo')}
    <p class="small muted" id="soloState">${esc(line)} The key is kept on this phone only and used only to talk to Claude.</p>
    ${st.key ? '' : `<label class="field"><span>Or put your Claude key in here (from platform.claude.com, starts sk-ant-)</span><input id="soloKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label>`}
    ${tog('quickVoice', 'Quick voice on this phone (answers start sooner; the studio voice is slower)', store.dev.quickVoice !== false, '', 'data-solo')}
    ${tog('callBackup', 'Alarm on this phone for calls ATLAS has booked (“wake me up at 7”), in case the PC is off', store.dev.callBackup !== false, '', 'data-solo')}</div>`;
}

export function bindSolo(body) {
  const el = $('[data-solo="soloOn"]', body); if (!el) return;
  $('[data-solo="quickVoice"]', body)?.addEventListener('change', e => { store.setDev('quickVoice', e.target.checked); ui.toast(e.target.checked ? 'Quick voice on' : 'Studio voice on this phone'); });
  $('[data-solo="callBackup"]', body)?.addEventListener('change', e => { store.setDev('callBackup', e.target.checked); window.atlas?.A.syncNativeSchedule?.(); ui.toast(e.target.checked ? 'Booked calls also ring as alarms here' : 'No backup alarms'); });
  $('#soloKey', body)?.addEventListener('change', e => {
    const ok = solo.setKey(e.target.value); e.target.value = '';
    ui.toast(ok ? 'Saved on this phone: it can answer with the PC off now' : "That doesn't look like a Claude key (it starts sk-ant-)", 4000);
    if (ok) $('#soloState', body).textContent = 'Ready: with the PC off, this phone asks Claude itself.';
  });
  el.addEventListener('change', async () => {
    solo.setOn(el.checked);
    if (el.checked) await solo.sync(api); else solo.forget();
    ui.toast(el.checked ? (solo.ready() ? 'I can answer from the phone when the PC is off' : 'Turned on: I need the Claude key from your PC') : 'Turned off');
  });
}

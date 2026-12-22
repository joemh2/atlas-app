// The start-up sequence: a self-test that reads ATLAS's real status, with sound, then reveals the HUD.
import { $, esc, sleep } from './util.js';
import { api } from './api.js';
import { solo } from './solo.js';
import { store } from './store.js';
import { Sky } from './sky.js';
import { dots, canDot } from './dots.js';

// 4.6 look: plain names for the start-up checks
const NAMES = { BIOS: 'ATLAS', LINK: 'Your PC', CPU: 'Processor', GPU: 'Graphics', CORE: 'AI', VOICE: 'Voice', EARS: 'Hearing', WAKE: 'Wake word', HOME: 'Smart home', MEMORY: 'Memory', WX: 'Weather', DIAG: 'Health check' };

let ac = null;
function audio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { } }
  if (ac && ac.state === 'suspended') ac.resume().catch(() => { });
  return ac;
}
function tone(f, d, { type = 'sine', vol = 0.05, at = 0, to = 0 } = {}) {
  const a = audio();
  if (!a || store.dev.sounds === false) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.05);
}
export const bootSfx = {
  power() { tone(48, 1.6, { type: 'sawtooth', vol: 0.03, to: 190 }); tone(96, 1.3, { vol: 0.045, to: 380, at: 0.12 }); },
  key() { tone(2100 + Math.random() * 500, 0.018, { type: 'square', vol: 0.008 }); },
  ok() { tone(1480, 0.045, { vol: 0.02 }); },
  warn() { tone(392, 0.14, { type: 'triangle', vol: 0.035 }); },
  done() { [392, 523, 659, 1047].forEach((f, i) => tone(f, 0.7, { vol: 0.022, at: i * 0.07 })); },
};

function reticle(svg) {
  const C = r => 2 * Math.PI * r;
  let ticks = '';
  for (let i = 0; i < 120; i++) {
    const a = i * Math.PI / 60, long = i % 10 === 0, r1 = long ? 168 : 176;
    ticks += `<line class="tk${long ? ' l' : ''}" x1="${(Math.cos(a) * r1).toFixed(1)}" y1="${(Math.sin(a) * r1).toFixed(1)}" x2="${(Math.cos(a) * 184).toFixed(1)}" y2="${(Math.sin(a) * 184).toFixed(1)}"/>`;
  }
  svg.innerHTML = `
    <circle class="r draw" r="190" style="--len:${C(190)}"/>
    <g class="spin1">${ticks}</g>
    <g class="spin2"><circle class="ra" r="146" stroke-dasharray="64 18 8 18" opacity=".85"/></g>
    <circle class="r draw" r="124" style="--len:${C(124)};animation-delay:.25s"/>
    <circle class="r draw" r="72" style="--len:${C(72)};animation-delay:.45s"/>
    <path class="r" d="M-34 0H-12M12 0H34M0 -34V-12M0 12V34"/>`;
}

// 4.6 look: before start-up runs (a phone waits for a tap), show the name and let the sky gather
let preSky = null;
const skyColors = sky => {
  const cs = getComputedStyle(document.documentElement);
  sky.setColors({ col: cs.getPropertyValue('--acc'), white: cs.getPropertyValue('--star-hi'), hot: cs.getPropertyValue('--acc2'), reduced: document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches });
};
function nameWord() {
  const word = $('#bootWord'), name = String(store.d.profile?.assistant || 'ATLAS');
  if (canDot(name) && name.length <= 10) { dots(word, name); word.classList.add('dots'); }
  else word.textContent = name.toUpperCase();
  word.classList.add('on');
}
export function bootPreview() {
  if ((document.documentElement.dataset.look || 'meridian') !== 'meridian' || preSky) return;
  nameWord();
  try { preSky = new Sky($('#bootSky'), { state: 'idle', build: 0, levelFn: () => 0 }); skyColors(preSky); preSky.assemble(0); } catch (e) { console.warn('boot sky', e); }
}

const tag = { ok: '<span class="k ok">[ OK ]</span>', wn: '<span class="k wn">[WARN]</span>', er: '<span class="k er">[FAIL]</span>', na: '<span class="k">[ -- ]</span>', run: '<span class="k">[ .. ]</span>' };
const within = (p, ms) => Promise.race([p.catch(() => null), sleep(ms).then(() => null)]);

export async function runBoot({ auto = false, weather, reveal, quick } = {}) {
  const el = $('#boot'), log = $('#bootLog'), bar = $('#bootBar'), state = $('#bootState');
  el.hidden = false;
  el.classList.add('running');
  if (auto) el.classList.add('auto');
  let skip = !!quick;
  const onSkip = e => { if (!e || e.type !== 'keydown' || !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) skip = true; };
  setTimeout(() => { addEventListener('keydown', onSkip); el.addEventListener('pointerdown', onSkip); }, 400);
  const wait = ms => (skip ? Promise.resolve() : sleep(ms));
  const M = (document.documentElement.dataset.look || 'meridian') === 'meridian';
  const clock = setInterval(() => { $('#bootClock').textContent = M ? new Date().toLocaleTimeString('en-GB') : new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'; }, 250);
  $('#bootVer').textContent = (M ? 'Version ' : 'v') + (api.info?.version || '4');
  let sky = null;
  if (M) {
    // the sky gathers itself while ATLAS checks its systems
    try {
      if (preSky) { sky = preSky; preSky = null; sky.setState('boot'); }
      else { sky = new Sky($('#bootSky'), { state: 'boot', build: 0, levelFn: () => 0 }); skyColors(sky); sky.assemble(0); }
    } catch (e) { console.warn('boot sky', e); }
  } else reticle($('#bootReticle'));
  bootSfx.power();
  const total = 11;
  let done = 0, warns = 0, fails = 0;
  const progress = () => { bar.style.width = Math.round((++done / total) * 100) + '%'; };
  const line = (html) => { const li = document.createElement('li'); li.innerHTML = html; log.appendChild(li); while (log.children.length > 12) log.firstChild.remove(); bootSfx.key(); return li; };
  const K = key => M ? esc(NAMES[key] || key) : key.padEnd(7, ' ').replace(/ /g, '&nbsp;');
  const check = async (key, promise, ms, fmt) => {
    const li = line(`${tag.run} <b>${K(key)}</b> …`);
    const v = await within(Promise.resolve(promise), skip ? 1 : ms);
    let r;
    try { r = fmt(v); } catch { r = ['na', 'n/a']; }
    li.innerHTML = `${tag[r[0]]} <b>${K(key)}</b> ${r[1]}`;
    if (r[0] === 'wn') { warns++; bootSfx.warn(); } else if (r[0] === 'er') { fails++; bootSfx.warn(); } else bootSfx.ok();
    progress();
    await wait(140);
    return v;
  };

  state.textContent = M ? 'Checking systems' : 'POWER-ON SELF TEST';
  await wait(350);
  const word = $('#bootWord');
  if (M) nameWord();
  else { word.innerHTML = 'ATLAS'.split('').map((c, i) => `<span class="c" style="animation-delay:${i * 90}ms">${c}</span>`).join(''); word.classList.add('on'); }
  [0, 90, 180, 270, 360].forEach(d => setTimeout(() => bootSfx.key(), d));

  // ask everything at once; each line waits for its own answer
  const infoP = api.refreshInfo();
  const ok = () => api.online && (api.info?.paired || api.info?.local);
  const teleP = infoP.then(() => ok() ? api.get('/api/telemetry?since=' + (Date.now() / 1000 - 8), { timeout: 3000 }) : null);
  const homeP = infoP.then(() => ok() ? api.get('/api/home', { timeout: 4000 }) : null);
  const diagP = infoP.then(() => ok() ? api.get('/api/diag', { timeout: 5000 }) : null);
  const wxP = weather ? Promise.resolve(weather()).catch(() => null) : Promise.resolve(null);

  line(M ? `${tag.ok} <b>${K('BIOS')}</b> version ${esc(api.info?.version || '')}, ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}` : `${tag.ok} <b>BIOS&nbsp;&nbsp;&nbsp;</b> ATLAS ${esc(api.info?.version || '')} · ${esc(navigator.platform || '')} · ${new Date().toLocaleDateString('en-GB')}`); progress();
  await wait(160);
  const info = await check('LINK', infoP, 3000, v => v && api.online
    ? ['ok', `${esc(v.host || 'host')} · ${esc((v.ips || [])[0] || '127.0.0.1')}${v.remote ? ' · tailscale ' + esc(typeof v.remote === 'string' ? v.remote : v.remote.ip || v.remote.host || 'up') : ''}${v.https_port ? ' · tls :' + v.https_port : ''}`]
    : ['er', 'host unreachable · local mode']);
  const tele = await check('CPU', teleP, 2500, v => {
    const s = v.static || {};
    return ['ok', `${esc(s.cpu || 'cpu')} · ${s.cores || '?'}c/${s.threads || '?'}t · ${s.ram_gb || '?'} GB`];
  });
  await check('GPU', Promise.resolve(tele), 1, v => {
    const g = v?.static?.gpu, last = (v?.samples || []).at(-1) || {};
    return g ? ['ok', `${esc(g.name)} · ${g.vram_gb} GB${last.temp != null ? ` · ${last.temp}°C` : ''}${last.watts != null ? ` · ${last.watts} W` : ''}${g.driver ? ` · drv ${esc(g.driver)}` : ''}`] : ['na', 'no NVIDIA telemetry'];
  });
  const ai = info?.ai || {};
  await check('CORE', Promise.resolve(info), 1, () => {
    if (!api.online) return solo.ready() ? ['ok', 'PC off · this phone answers through Claude'] : ['er', 'offline'];
    if (ai.model) return ['ok', `${esc(ai.model)}${ai.tools ? ' · tools' : ''}${ai.vision ? ' · vision' : ''}${ai.speed?.tokens_per_s ? ` · ${Math.round(ai.speed.tokens_per_s)} tok/s` : ''}`];
    if (ai.pull?.status && !['success', 'error'].includes(ai.pull.status)) return ['wn', `downloading ${esc(ai.pull.model || '')} ${ai.pull.pct || 0}%`];
    return ['er', ai.installed === false ? 'engine not installed' : 'no model loaded'];
  });
  await check('VOICE', Promise.resolve(info), 1, v => {
    const vo = v?.voice || {};
    return vo.available && vo.voice ? ['ok', `${esc(String(vo.voice).replace(':', ' · '))}`] : ['wn', 'neural voice unavailable · device voice'];
  });
  await check('EARS', Promise.resolve(info), 1, v => {
    const e = v?.ears || {};
    return e.available ? [e.error ? 'wn' : 'ok', `whisper ${esc(e.model || '')} · ${e.device === 'cuda' ? 'cuda' : 'cpu'}${e.ready ? '' : ' · on demand'}`] : ['wn', 'whisper not installed · browser recognition'];
  });
  if (api.info?.local) await check('WAKE', Promise.resolve(info), 1, v => {
    const e = v?.ear || {};
    if (!e.available) return ['wn', 'microphone library missing'];
    if (!e.enabled) return ['na', 'wake word off'];
    if (e.state === 'error') return ['er', esc(e.error || 'microphone unavailable')];
    return ['ok', `"${esc(String((store.d.profile?.wake || ['atlas'])[0]).toUpperCase())}" · ${esc(e.device || 'default mic')}${e.whisper ? '' : ' · waiting for whisper'}`];
  });
  await check('HOME', homeP, 2500, v => {
    const d = (v?.devices || []).filter(x => x.type !== 'scene');
    return d.length ? ['ok', `${d.length} devices · ${d.filter(x => x.on).length} on · ${[...new Set(d.map(x => x.kind))].join(' ')}`] : ['na', 'no devices found'];
  });
  const g = store.d.growth?.stats || {};
  line(`${tag.ok} <b>${M ? K('MEMORY') : 'MEMORY&nbsp;'}</b> ${(store.d.memory || []).length} facts · ${g.knowledge ?? '–'} items · ${(store.d.lessons || []).length} lessons · ${(store.d.shortcuts || []).length} shortcuts`); progress();
  await wait(140);
  const wx = await check('WX', wxP, 2500, v => v?.now ? ['ok', `${esc(v.place || '')} ${Math.round(v.now.temp)}° · ${esc(v.now.text || '')} · wind ${Math.round(v.now.wind || 0)}`] : ['na', 'no weather data']);
  const diag = await check('DIAG', diagP, 4000, v => {
    if (!v?.checks) return ['na', 'skipped'];
    const bad = v.checks.filter(c => c.status === 'warn' || c.status === 'fail');
    return bad.length ? ['wn', `${bad.length} attention: ${esc(bad.slice(0, 3).map(c => c.name).join(', '))}`] : ['ok', `${v.checks.length} checks passed`];
  });

  bar.style.width = '100%';
  state.textContent = M ? (fails ? `Ready, with ${fails} problem${fails > 1 ? 's' : ''} to look at` : warns ? `Ready, with ${warns} warning${warns > 1 ? 's' : ''}` : 'All systems ready')
    : fails ? `ONLINE WITH ${fails} FAULT${fails > 1 ? 'S' : ''}` : warns ? `SYSTEMS ONLINE · ${warns} WARNING${warns > 1 ? 'S' : ''}` : 'ALL SYSTEMS NOMINAL';
  bootSfx.done();
  await wait(skip ? 0 : 650);
  clearInterval(clock);
  removeEventListener('keydown', onSkip);
  reveal?.();
  el.classList.add('out');
  await sleep(700);
  el.hidden = true;
  el.classList.remove('out', 'running');
  sky?.destroy();
  return { warns, fails, wx, diag, ai: info?.ai };
}

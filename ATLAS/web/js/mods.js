// Changes ATLAS made to itself (see mods.py). Style mods become one stylesheet; panel mods each run in a sealed
// frame (no access to this page, its storage or the network) and can only ask for the few things below.
import { $, $$, esc } from './util.js';
import { api, isHost } from './api.js';
import { voice } from './voice.js';
import { ui } from './ui.js';
import { core } from './core.js';

const SAFE_TOOLS = ['weather', 'news', 'markets', 'sports', 'web_search', 'system_status', 'transport', 'time_in', 'sky', 'calculate'];
const VARS = ['--acc', '--acc2', '--a', '--a2', '--bg', '--ink', '--dim', '--faint', '--line', '--line2', '--ok', '--warn', '--bad', '--ui', '--code'];
let rev = -1, lastSeen = 0, loaded = false, A = null, timer = 0, fast = false;
const frames = new Map();   // mod id -> iframe

function frameDoc(mod) {
  const cs = getComputedStyle(document.documentElement);
  const vars = VARS.map(v => `${v}:${cs.getPropertyValue(v).trim()}`).join(';');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; media-src data: https:">
<style>:root{${vars};color-scheme:dark} html,body{margin:0;padding:0;background:transparent;color:var(--ink);font:14px/1.45 var(--ui);font-stretch:87.5%;overflow:hidden}
*{box-sizing:border-box} button{font:inherit;color:inherit;background:rgba(var(--a),.08);border:1px solid rgba(var(--a),.35);padding:5px 10px;cursor:pointer}
input{font:inherit;color:inherit;background:rgba(0,0,0,.35);border:1px solid rgba(var(--a),.3);padding:5px 8px}</style>
<script>(()=>{let n=0;const w={};
addEventListener('message',e=>{const m=e.data||{};const p=w[m.id];if(!p)return;delete w[m.id];m.ok?p[0](m.val):p[1](new Error(m.val))});
const call=(op,args)=>new Promise((res,rej)=>{const id=++n;w[id]=[res,rej];parent.postMessage({id,op,args},'*');setTimeout(()=>{if(w[id]){delete w[id];rej(new Error(op+' timed out'))}},30000)});
window.atlas={get:url=>call('get',{url}),tool:(name,args)=>call('tool',{name,args}),say:text=>call('say',{text}),save:(k,v)=>call('save',{k,v}),load:k=>call('load',{k})};
const err=m=>parent.postMessage({op:'error',args:{msg:String(m).slice(0,300)}},'*');
addEventListener('error',e=>err(e.message||e));addEventListener('unhandledrejection',e=>err((e.reason&&e.reason.message)||e.reason));
const size=()=>parent.postMessage({op:'height',args:{h:document.documentElement.scrollHeight}},'*');
addEventListener('load',()=>{size();new ResizeObserver(size).observe(document.body)});})();</script>
</head><body>${mod.html || ''}</body></html>`;
}

function slot(mod) {
  if (mod.where === 'left') return $('.dash .col-l');
  if (mod.where === 'centre') return $('#log')?.parentElement;
  if (mod.where === 'system') return $('.view-in.sys');
  return $('.dash .col-r');
}

function apply(view) {
  const on = (view.mods || []).filter(m => m.on !== false);
  let st = $('#modsCss');
  if (!st) { st = document.createElement('style'); st.id = 'modsCss'; document.head.appendChild(st); }
  st.textContent = on.filter(m => m.kind === 'style').map(m => `/* ${m.title} */\n${m.css || ''}`).join('\n');
  const keep = new Set();
  for (const m of on.filter(x => x.kind === 'panel')) {
    keep.add(m.id);
    let sec = $(`section.panel.mod[data-mod="${m.id}"]`);
    const sig = String(m.t) + (m.html || '').length;
    if (sec && sec.dataset.sig === sig && sec.parentElement === slot(m)) continue;
    sec?.remove();
    const host = slot(m); if (!host) continue;
    sec = document.createElement('section');
    sec.className = 'panel mod'; sec.dataset.mod = m.id; sec.dataset.title = m.title; sec.dataset.sig = sig;
    const fr = document.createElement('iframe');
    fr.setAttribute('sandbox', 'allow-scripts');
    fr.setAttribute('title', m.title);
    fr.className = 'mod-frame';
    fr.srcdoc = frameDoc(m);
    sec.appendChild(fr);
    const er = document.createElement('div'); er.className = 'mod-err'; er.hidden = true; sec.appendChild(er);
    host.appendChild(sec);
    frames.set(m.id, fr);
  }
  $$('section.panel.mod').forEach(s => { if (!keep.has(s.dataset.mod)) { frames.delete(s.dataset.mod); s.remove(); } });
  core.setTheme();
}

async function refresh(force) {
  try {
    const v = await api.get('/api/mods', { timeout: 6000 });
    if (!v || v.error) return;
    if (force || v.rev !== rev) { rev = v.rev; apply(v); keep(v); }
    const busy = !!v.building;
    if (busy !== fast) { fast = busy; schedule(); A?.setUpgrading?.(busy); }
    if (!loaded) { loaded = true; lastSeen = v.last?.t || 0; return; }
    if (v.last && v.last.t > lastSeen) {
      lastSeen = v.last.t;
      if (A) A.lastUpgrade = Date.now();
      if (v.last.say) { ui.addAi(v.last.say); voice.speak(v.last.say); }
      if (v.last.escalated) startUpgrading();  // not a looks change: Claude Code took it over
    }
  } catch { }
}

function schedule() { clearInterval(timer); timer = setInterval(refresh, fast ? 2500 : 20000); }

window.addEventListener('message', async e => {
  let id = null;
  for (const [k, f] of frames) if (f.contentWindow === e.source) id = k;
  if (!id) return;
  const { op, args = {} } = e.data || {};
  const reply = (ok, val) => { if (e.data.id) e.source.postMessage({ id: e.data.id, ok, val }, '*'); };
  try {
    if (op === 'height') { const f = frames.get(id); if (f) f.style.height = Math.max(24, Math.min(1200, Number(args.h) || 0)) + 'px'; return; }
    if (op === 'error') {
      const box = $(`section.panel.mod[data-mod="${id}"] .mod-err`);
      if (box) { box.hidden = false; box.textContent = 'ERR · ' + String(args.msg || '').slice(0, 160); }
      if (isHost) api.post('/api/mods', { action: 'error', id, msg: String(args.msg || '') }).catch(() => { });
      return;
    }
    if (op === 'get') { const r = await api.get('/api/mods/fetch?url=' + encodeURIComponent(String(args.url || '')), { timeout: 20000 }); if (r.error) throw new Error(r.error); return reply(true, r.text); }
    if (op === 'tool') {
      if (!SAFE_TOOLS.includes(args.name)) throw new Error('not available to panels: ' + args.name);
      const r = await api.post('/api/tool', { name: args.name, args: args.args || {} }, { timeout: 30000 });
      return reply(true, r.result ?? r);
    }
    if (op === 'say') { voice.speak(String(args.text || '').slice(0, 400)); return reply(true, null); }
    if (op === 'save') { localStorage.setItem(`atlas.mod.${id}.${args.k}`, JSON.stringify(args.v ?? null)); return reply(true, null); }
    if (op === 'load') { const v = localStorage.getItem(`atlas.mod.${id}.${args.k}`); return reply(true, v == null ? null : JSON.parse(v)); }
    throw new Error('unknown request ' + op);
  } catch (err) { reply(false, String(err?.message || err)); }
});

// upgrades to ATLAS's own code (engineer.py, done by Claude Code): announce the result, then restart into it
let upLast = -1, upTimer = 0;
function startUpgrading() { upPoll(); clearInterval(upTimer); upTimer = setInterval(upPoll, 4000); A?.setUpgrading?.(true); }
async function upPoll() {
  const st = await api.get('/api/upgrade', { timeout: 6000 }).catch(() => null);
  if (!st) return;
  A?.setUpgrading?.(!!st.busy || fast);
  if (upLast < 0) upLast = st.last?.t || 0;
  else if (st.last && st.last.t > upLast) {
    upLast = st.last.t;
    if (st.last.say) { ui.addAi(st.last.say); voice.speak(st.last.say); }
    if (st.last.ok) restartApp();
  }
  if (!st.busy && upTimer) { clearInterval(upTimer); upTimer = 0; }
}
async function restartApp() {
  await new Promise(r => setTimeout(r, 1500));
  await voice.waitIdle?.();
  if (window.pywebview?.api?.restart) window.pywebview.api.restart();
  else ui.toast('Restart ATLAS from the tray to load the upgrade.', 8000);
}

// Your design is kept on this device too, so it stays when the PC is off (the page then can't ask the PC for it).
const SAVED = 'atlas.mods';
function keep(v) { try { localStorage.setItem(SAVED, JSON.stringify({ rev: v.rev, mods: v.mods || [] })); } catch { } }
function saved() { try { return JSON.parse(localStorage.getItem(SAVED) || 'null'); } catch { return null; } }

// the look straight away, before ATLAS has even started up (and with the PC off)
(() => {
  const sv = saved();
  if (!sv || !Array.isArray(sv.mods)) return;
  const st = document.createElement('style'); st.id = 'modsCss';
  st.textContent = sv.mods.filter(m => m.on !== false && m.kind === 'style').map(m => `/* ${m.title} */\n${m.css || ''}`).join('\n');
  document.head.appendChild(st);
})();

export const mods = {
  init(app) {
    A = app;
    const s = saved();
    if (s && Array.isArray(s.mods)) { try { apply(s); rev = s.rev; } catch { } }   // straight away, PC or no PC
    refresh(true); schedule(); upPoll();
  },
  upgrading: startUpgrading,
  restart: restartApp,
  refresh: () => refresh(true),
  building() { fast = true; schedule(); A?.setUpgrading?.(true); },
};

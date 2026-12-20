// Ctrl+K: a command palette for everything: screens, power, devices, routines and common commands.
// Anything that doesn't match is sent to ATLAS as a command.
import { $, esc } from './util.js';
import { store } from './store.js';
import { VIEWS } from './views.js';

const COMMANDS = ['Brief me', 'System status', "What's on my screen?", 'Run diagnostics', 'Next buses', 'Line status', 'Speed test',
  'Who is on my network?', 'Lights off', 'Lights on', 'Pause', 'Next track', 'Volume 30', 'Lock my PC', 'Switch to high performance power plan',
  'Switch to balanced power plan', 'What have you learned?', "What's using my CPU?", 'Weather this week', 'News', 'Where is the ISS?'];

function score(q, label) {
  if (!q) return 1;
  const l = label.toLowerCase();
  if (l.includes(q)) return 100 - l.indexOf(q);
  let i = 0, s = 0, last = -2;
  for (const ch of q) {
    const j = l.indexOf(ch, i);
    if (j < 0) return 0;
    s += j === last + 1 ? 3 : 1;
    last = j; i = j + 1;
  }
  return s;
}

export function initPalette(A) {
  const el = $('#palette'), inp = $('#palIn'), list = $('#palList');
  let items = [], sel = 0;

  const sources = () => {
    const out = [];
    for (const [id, name] of VIEWS) out.push({ label: name, kind: 'screen', run: () => A.views.setView(id) });
    out.push({ label: 'Settings', kind: 'screen', run: () => A.openSettings() });
    for (const [a, l] of [['sleep', 'Sleep PC'], ['restart', 'Restart PC'], ['shutdown', 'Shut down PC'], ['lock', 'Lock PC'], ['screen_off', 'Screen off'], ['cancel', 'Cancel shutdown']])
      out.push({ label: l, kind: 'power', run: () => A.powerAct(a) });
    for (const d of A.views.home?.devices || []) {
      if (d.type === 'scene') out.push({ label: `Scene: ${d.name}`, kind: d.room || 'scene', run: () => A.homeAct('id:' + d.id, 'on') });
      else out.push({ label: `${d.on ? 'Turn off' : 'Turn on'} ${d.name}`, kind: d.room || d.type, run: () => A.homeAct('id:' + d.id, 'toggle') });
    }
    for (const r of store.d.routines || []) out.push({ label: `Run ${String(r.trigger || '').split(',')[0]}`, kind: 'routine', run: () => A.ask(String(r.trigger || '').split(',')[0]) });
    for (const c of COMMANDS) out.push({ label: c, kind: 'command', run: () => A.ask(c) });
    return out;
  };

  const render = () => {
    const q = inp.value.trim().toLowerCase();
    items = sources().map(x => ({ ...x, s: score(q, x.label) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 12);
    if (q) items.push({ label: inp.value.trim(), kind: 'ask atlas', run: () => A.ask(inp.value.trim()), s: 0 });
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.innerHTML = items.map((x, i) => `<li data-i="${i}" aria-selected="${i === sel}"><b>${esc(x.label)}</b><span>${esc(x.kind)}</span></li>`).join('');
  };
  const open = () => { el.hidden = false; inp.value = ''; sel = 0; render(); inp.focus(); };
  const close = () => { el.hidden = true; };
  const go = (i) => { const x = items[i]; close(); if (x) x.run(); };

  addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && document.activeElement !== inp;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); el.hidden ? open() : close(); return; }
    if (!el.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); render(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(sel); }
      return;
    }
    if (e.key === '/' && !typing && !$('#app').hidden) { e.preventDefault(); open(); }
  });
  inp.addEventListener('input', () => { sel = 0; render(); });
  list.addEventListener('click', e => { const li = e.target.closest('li'); if (li) go(+li.dataset.i); });
  el.addEventListener('click', e => { if (e.target === el) close(); });
  A.palette = { open, close };
}

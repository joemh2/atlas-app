// Your phone as a remote for the PC: trackpad, live screen, keyboard, media and power.
import { $, esc, sleep } from './util.js';
import { I } from './icons.js';
import { api } from './api.js';
import { ui } from './ui.js';
import { store } from './store.js';
import { native } from './native.js';

const KEYS = [['Esc', 'esc'], ['Tab', 'tab'], ['Enter', 'enter'], ['Delete', 'backspace'], ['Space', 'space'], ['←', 'left'], ['↑', 'up'], ['↓', 'down'], ['→', 'right'],
  ['Copy', 'ctrl+c'], ['Paste', 'ctrl+v'], ['Undo', 'ctrl+z'], ['Select all', 'ctrl+a'], ['Switch app', 'alt+tab'], ['Close window', 'alt+f4'], ['Desktop', 'win+d'],
  ['Start', 'win'], ['Refresh', 'f5'], ['Full screen', 'f11'], ['Task view', 'win+tab'], ['Snip', 'win+shift+s'], ['Lock', 'win+l'], ['Page up', 'pageup'], ['Page down', 'pagedown']];
const post = (body) => api.post('/api/remote', body, { timeout: 6000 }).catch(e => { if (e?.data?.error) ui.toast(e.data.error, 3500); });

export const remote = {
  A: null, mode: 'pad', frameOn: false, frameUrl: '', padIv: 0, lastType: '',

  init(A) { this.A = A; },

  render() {
    this.mode = store.dev.remoteMode || 'pad';
    const supported = api.info?.features?.remote !== false;
    ui.fill('remote', `
      <div class="view-head"><div><h2>Remote</h2><p>${supported ? `${esc(api.info?.host || 'host')} · input, display, power` : 'remote input needs the Windows host'}</p></div>
        <div class="seg" role="group" aria-label="Remote mode">${[['pad', 'Trackpad'], ['screen', 'Screen'], ['keys', 'Keyboard'], ['power', 'Power']].map(([k, l]) => `<button data-act="remote-mode" data-m="${k}" aria-pressed="${k === this.mode}">${l}</button>`).join('')}</div></div>
      <div id="remoteBody"></div>
      <div class="mediabar">
        <button class="icon-btn" data-act="media" data-a="previous" aria-label="Previous">${I.prev}</button>
        <button class="icon-btn" data-act="media" data-a="play_pause" aria-label="Play or pause">${I.play}</button>
        <button class="icon-btn" data-act="media" data-a="next" aria-label="Next">${I.next}</button>
        <span class="grow" id="rmNow"></span>
        <button class="icon-btn" data-act="media" data-a="volume_down" aria-label="Volume down">−</button>
        <button class="icon-btn" data-act="media" data-a="volume_up" aria-label="Volume up">+</button>
        <button class="icon-btn" data-act="media" data-a="mute" aria-label="Mute">${I.mute}</button>
      </div>`);
    this.renderBody();
    this.renderMedia();
  },

  renderMedia() {
    const el = $('#rmNow'), m = this.A.views?.media;
    if (!el) return;
    const np = m?.playing;
    el.textContent = np ? `${np.title}${np.artist ? ' · ' + np.artist : ''}` : m?.volume ? `Volume ${m.volume.level}%` : '';
  },

  setMode(m) { store.setDev('remoteMode', m); this.render(); },

  renderBody() {
    const box = $('#remoteBody');
    if (!box) return;
    this.stop();
    if (this.mode === 'pad') {
      box.innerHTML = `<div class="pad" id="pad"><i class="dot"></i><div class="hint">drag · tap · 2-finger scroll / right-click · hold to drag</div></div>
        <div class="pad-btns"><button data-act="rclick" data-b="left">Left click</button><button data-act="rclick" data-b="right">Right click</button></div>`;
      this.wirePad($('#pad'));
    } else if (this.mode === 'screen') {
      box.innerHTML = `<div class="row gap wrap between" style="margin-bottom:8px"><span></span>
        <span class="row gap"><button class="btn sm" data-act="remote-q">${store.dev.screenQ === 'high' ? 'Sharper' : 'Faster'}</button></span></div>
        <div class="screenview"><img id="scr" alt="Your PC screen" draggable="false"><span class="fps" id="fps">Connecting…</span></div>`;
      this.wireScreen($('#scr'));
      this.frameLoop();
    } else if (this.mode === 'keys') {
      box.innerHTML = `<div class="typebox"><input class="inp" id="typeIn" placeholder="Type here to type on your PC" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send">
        <button class="btn primary" data-act="type-send">Send</button></div>
        <label class="toggle"><span>Type as I write<small>Each letter goes straight to the PC</small></span><input type="checkbox" class="switch" id="liveType" ${store.dev.liveType ? 'checked' : ''}></label>
        <div class="keys">${KEYS.map(([l, k]) => `<button data-act="key" data-k="${k}">${esc(l)}</button>`).join('')}</div>`;
      const inp = $('#typeIn'), live = $('#liveType');
      this.lastType = '';
      live.addEventListener('change', () => store.setDev('liveType', live.checked));
      inp.addEventListener('input', () => {
        if (!live.checked) return;
        const v = inp.value, old = this.lastType;
        let i = 0; while (i < v.length && i < old.length && v[i] === old[i]) i++;
        const del = old.length - i, add = v.slice(i);
        if (del > 0) post({ op: 'key', keys: 'backspace', times: del });
        if (add) post({ op: 'type', text: add });
        this.lastType = v;
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); if (live.checked) { post({ op: 'key', keys: 'enter' }); inp.value = ''; this.lastType = ''; } else this.sendTyped(); }
      });
    } else {
      box.innerHTML = `<div class="power-grid">
        <button class="pbtn" data-act="power" data-a="sleep">${I.sleep}Sleep</button>
        <button class="pbtn" data-act="power" data-a="restart">${I.restart}Restart</button>
        <button class="pbtn warn" data-act="power" data-a="shutdown">${I.power}Shut down</button>
        <button class="pbtn" data-act="power" data-a="hibernate">${I.sleep}Hibernate</button>
        <button class="pbtn" data-act="power" data-a="lock">${I.lock}Lock</button>
        <button class="pbtn" data-act="power" data-a="screen_off">${I.screenOff}Screen off</button>
        <button class="pbtn" data-act="power" data-a="sign_out">${I.signout}Sign out</button>
        <button class="pbtn" data-act="power" data-a="cancel">${I.close}Cancel shutdown</button></div>
        <div class="note">To turn the PC <b>on</b> from your phone, it needs Wake-on-LAN. Check it in System, then Network. Sleep wakes up most reliably.</div>`;
    }
  },

  stop() { this.frameOn = false; clearInterval(this.padIv); this.padIv = 0; },

  sendTyped() {
    const inp = $('#typeIn');
    if (!inp || !inp.value) return;
    post({ op: 'type', text: inp.value });
    inp.value = ''; this.lastType = '';
    native.haptic();
  },

  wirePad(el) {
    const pts = new Map();
    let start = null, moved = 0, hold = 0, dragging = false, two = null, scrollAcc = 0, acc = { dx: 0, dy: 0 };
    const flush = () => { if (Math.abs(acc.dx) >= 1 || Math.abs(acc.dy) >= 1) { const dx = Math.round(acc.dx), dy = Math.round(acc.dy); acc.dx -= dx; acc.dy -= dy; post({ op: 'move', dx, dy }); } };
    this.padIv = setInterval(flush, 33);
    const dot = el.querySelector('.dot');
    const place = e => { const r = el.getBoundingClientRect(); dot.style.left = (e.clientX - r.left) + 'px'; dot.style.top = (e.clientY - r.top) + 'px'; };
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture?.(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.classList.add('touch'); place(e);
      if (pts.size === 1) {
        start = { t: performance.now() }; moved = 0;
        hold = setTimeout(() => { if (moved < 10 && pts.size === 1) { dragging = true; native.haptic('medium'); post({ op: 'down' }); } }, 480);
      } else if (pts.size === 2) { clearTimeout(hold); two = { t: performance.now(), moved: 0 }; }
    });
    el.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      place(e);
      if (pts.size === 1 && !two) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 10) clearTimeout(hold);
        const gain = 1.5 + Math.min(2.5, Math.hypot(dx, dy) / 10);
        acc.dx += dx * gain; acc.dy += dy * gain;
      } else if (pts.size === 2 && two) {
        two.moved += Math.abs(dy);
        scrollAcc += dy / 2;
        if (Math.abs(scrollAcc) > 10) { post({ op: 'scroll', dy: Math.round(scrollAcc * 6) }); scrollAcc = 0; }
      }
    });
    const up = e => {
      pts.delete(e.pointerId);
      if (pts.size) return;
      clearTimeout(hold);
      el.classList.remove('touch');
      flush();
      const dt = performance.now() - (start?.t || 0);
      if (dragging) { post({ op: 'up' }); dragging = false; }
      else if (two) { if (two.moved < 12 && performance.now() - two.t < 400) { post({ op: 'click', button: 'right' }); native.haptic(); } }
      else if (moved < 10 && dt < 260) { post({ op: 'click', button: 'left' }); native.haptic(); }
      two = null; scrollAcc = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('wheel', e => { e.preventDefault(); post({ op: 'scroll', dy: Math.round(-e.deltaY) }); }, { passive: false });
  },

  wireScreen(img) {
    let hold = 0, held = false, lastTap = 0;
    const frac = e => { const r = img.getBoundingClientRect(); return { fx: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), fy: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
    img.addEventListener('pointerdown', e => { held = false; hold = setTimeout(() => { held = true; native.haptic('medium'); post({ op: 'tap', ...frac(e), button: 'right' }); }, 550); });
    img.addEventListener('pointerup', e => {
      clearTimeout(hold);
      if (held) return;
      const now = performance.now();
      const double = now - lastTap < 320;
      lastTap = double ? 0 : now;
      post({ op: 'tap', ...frac(e), action: double ? 'double' : 'click' });
      native.haptic();
    });
    img.addEventListener('pointercancel', () => clearTimeout(hold));
    img.addEventListener('contextmenu', e => e.preventDefault());
  },

  async frameLoop() {
    this.frameOn = true;
    const times = [];
    while (this.frameOn && this.mode === 'screen' && document.body.dataset.view === 'remote') {
      if (document.hidden) { await sleep(500); continue; }
      const t0 = performance.now();
      try {
        const hi = store.dev.screenQ === 'high';
        const res = await api.req(`/api/remote/frame?w=${hi ? 1600 : 1000}&q=${hi ? 72 : 50}`, { raw: true, timeout: 8000 });
        const blob = await res.blob();
        const img = $('#scr');
        if (!img) break;
        const url = URL.createObjectURL(blob);
        await new Promise(r => { img.onload = r; img.onerror = r; img.src = url; });
        if (this.frameUrl) URL.revokeObjectURL(this.frameUrl);
        this.frameUrl = url;
        times.push(performance.now()); while (times.length > 8) times.shift();
        const fps = times.length > 1 ? (times.length - 1) / ((times.at(-1) - times[0]) / 1000) : 0;
        const f = $('#fps'); if (f) f.textContent = `${fps.toFixed(1)} fps`;
      } catch (e) {
        const f = $('#fps'); if (f) f.textContent = e?.code === 503 ? 'Screen capture unavailable' : 'Reconnecting…';
        await sleep(1200);
      }
      await sleep(Math.max(0, 140 - (performance.now() - t0)));
    }
  },
};

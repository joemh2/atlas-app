// Bridge to the ATLAS iPhone app (when this page runs inside it). In a browser everything here is a no-op.
const H = window.webkit?.messageHandlers?.atlas;

export const native = {
  ok: !!H,
  seq: 0,
  pending: new Map(),
  handlers: {},
  info: null,

  on(name, fn) { (this.handlers[name] ||= []).push(fn); },
  post(cmd, data = {}) { try { H?.postMessage({ cmd, ...data }); } catch { } },
  call(cmd, data = {}, timeout = 30000) {
    if (!H) return Promise.resolve(null);
    return new Promise(resolve => {
      const id = ++this.seq;
      this.pending.set(id, resolve);
      this.post(cmd, { id, ...data });
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); resolve(null); } }, timeout);
    });
  },
  haptic(style = 'light') { this.post('haptic', { style }); },
};

window.atlasNative = {
  reply(id, value) { const r = native.pending.get(id); if (r) { native.pending.delete(id); r(value); } },
  emit(name, data) { (native.handlers[name] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); },
};

function link() {
  let wol = null;
  try { wol = JSON.parse(localStorage.getItem('atlas.wol') || 'null'); } catch { }
  return { token: localStorage.getItem('atlas.token') || '', wol };
}
native.saveLink = (extra = {}) => native.post('saveLink', { ...link(), ...extra });

if (H) {
  document.documentElement.classList.add('native');
  native.call('hello', link(), 4000).then(v => {
    native.info = v;
    window.__atlasLocalAI = !!(v && v.localAI);   // the iPhone's own AI (iOS 26), for solo.js
    // iPhone app 4+: it keeps its own copy of this page (so it opens with the PC off). Loaded from the PC, hand this
    // device's settings over to that copy first.
    if (v && v.local && location.protocol !== 'atlas:') {
      const items = {};
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('atlas')) items[k] = localStorage.getItem(k); } } catch { }
      native.call('handover', { items }, 8000).catch(() => { });
    }
  });
}

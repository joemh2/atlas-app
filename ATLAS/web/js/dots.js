// Dot-matrix lettering for the 4.6 look: each character is a 5 x 7 grid of points, lit or unlit, like a star chart or
// an LED panel. Used for the clock and the start-up name. Changing the text only flips which points are lit, so the
// change fades over (CSS) instead of jumping.
const G = {
  '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 00010 00100 01000 11111', '3': '11111 00010 00100 00010 00001 10001 01110',
  '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
  ':': '0 0 1 0 1 0 0', '.': '0 0 0 0 0 0 1', ' ': '000 000 000 000 000 000 000', '-': '00000 00000 00000 11111 00000 00000 00000',
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01110 10001 10000 10000 10000 10001 01110',
  D: '11100 10010 10001 10001 10001 10010 11100', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '01110 00100 00100 00100 00100 00100 01110',
  J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 10001 01010 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
};
const rows = ch => (G[ch] || G[' ']).split(' ');

export const canDot = text => [...String(text).toUpperCase()].every(c => G[c]);

// draws `text` into `el` as an SVG of points; the same layout again only relights points
export function dots(el, text) {
  if (!el) return;
  const t = String(text).toUpperCase();
  const glyphs = [...t].map(rows);
  const shape = glyphs.map(g => g[0].length).join(',');
  if (el.dataset.shape === shape && el.firstElementChild) {
    const cs = el.firstElementChild.children;
    let i = 0;
    for (const g of glyphs) for (const r of g) for (const c of r) { const on = c === '1'; const n = cs[i++]; if (n && n.classList.contains('on') !== on) n.classList.toggle('on', on); }
    el.setAttribute('aria-label', text);
    return;
  }
  let x = 0, out = '';
  for (const g of glyphs) {
    const w = g[0].length;
    for (let r = 0; r < 7; r++) for (let c = 0; c < w; c++) out += `<circle cx="${(x + c) * 10 + 5}" cy="${r * 10 + 5}" r="3.4"${g[r][c] === '1' ? ' class="on"' : ''}/>`;
    x += w + 1;
  }
  el.dataset.shape = shape;
  el.innerHTML = `<svg viewBox="0 0 ${Math.max(10, x * 10 - 10)} 70" aria-hidden="true" focusable="false">${out}</svg>`;
  el.setAttribute('aria-label', text);
}

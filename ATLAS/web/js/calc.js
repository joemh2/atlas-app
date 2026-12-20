// Safe calculator (no eval) and unit conversions.
import { numberize, fmtNum } from './util.js';

const FUNCS = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  ln: Math.log, log: Math.log10, exp: Math.exp,
  sin: x => Math.sin(x * Math.PI / 180), cos: x => Math.cos(x * Math.PI / 180), tan: x => Math.tan(x * Math.PI / 180),
  fact: x => { if (x < 0 || x > 170 || x % 1) return NaN; let r = 1; for (let i = 2; i <= x; i++) r *= i; return r; },
};
const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 4, 'neg': 3 };

function tokenize(s) {
  const out = [];
  const re = /\s*(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+|[a-z]+|[-+*/^%(),!])/gy;
  let m;
  while (re.lastIndex < s.length) {
    m = re.exec(s);
    if (!m) { if (/^\s*$/.test(s.slice(re.lastIndex))) break; throw new Error('bad'); }
    out.push(m[1]);
  }
  return out;
}

export function evaluate(expr) {
  const toks = tokenize(expr.toLowerCase());
  const out = [], ops = [];
  let prev = null;
  const apply = op => {
    if (op === 'neg') { out.push(-out.pop()); return; }
    if (op in FUNCS) { out.push(FUNCS[op](out.pop())); return; }
    const b = out.pop(), a = out.pop();
    if (a === undefined || b === undefined) throw new Error('bad');
    out.push(op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : op === '%' ? a % b : a ** b);
  };
  for (const t of toks) {
    if (/^[\d.]/.test(t) || t === 'pi' || t === 'e') {
      if (prev && /^[\d.)]/.test(prev)) ops.push('*');
      out.push(t === 'pi' ? Math.PI : t === 'e' ? Math.E : parseFloat(t));
      while (ops.length && ops.at(-1) in FUNCS) apply(ops.pop());
    }
    else if (t in FUNCS) ops.push(t);
    else if (t === '(') { if (prev && /^[\d.)]/.test(prev)) ops.push('*'); ops.push(t); }
    else if (t === ')') { while (ops.length && ops.at(-1) !== '(') apply(ops.pop()); if (ops.pop() !== '(') throw new Error('bad'); if (ops.length && ops.at(-1) in FUNCS) apply(ops.pop()); }
    else if (t === '!') out.push(FUNCS.fact(out.pop()));
    else if (t in PREC) {
      let op = t;
      if (t === '-' && (prev === null || prev in PREC || prev === '(' || prev === ',')) op = 'neg';
      else if (t === '+' && (prev === null || prev in PREC || prev === '(')) { prev = t; continue; }
      while (ops.length && ops.at(-1) !== '(' && !(ops.at(-1) in FUNCS) &&
        (PREC[ops.at(-1)] > PREC[op] || (PREC[ops.at(-1)] === PREC[op] && op !== '^' && op !== 'neg'))) apply(ops.pop());
      ops.push(op);
    } else throw new Error('bad token ' + t);
    prev = t;
  }
  while (ops.length) { const o = ops.pop(); if (o === '(') throw new Error('bad'); apply(o); }
  if (out.length !== 1) throw new Error('bad');
  return out[0];
}

// Turn spoken maths into an expression. Returns null if it doesn't look like maths.
export function mathFromSpeech(text) {
  let s = numberize(String(text).toLowerCase(), { loneOne: true })
    .replace(/^(what'?s|what is|whats|calculate|compute|work out|how much is|tell me|solve|evaluate)\s+/, '')
    .replace(/[?=]+$/, '').replace(/,/g, '').trim();
  if (!/\d|pi\b/.test(s)) return null;
  s = s
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+/g, '($1/100)*')
    .replace(/\bsquare root of\s+/g, 'sqrt ').replace(/\bcube root of\s+/g, 'cbrt ')
    .replace(/\b(\d+(?:\.\d+)?)\s+factorial\b/g, '$1!')
    .replace(/\bsquared\b/g, '^2').replace(/\bcubed\b/g, '^3')
    .replace(/\bto the power of\b|\bto the power\b|\braised to( the power of)?\b|\bpower of\b/g, '^')
    .replace(/\bmultiplied by\b|\btimes\b|\bx\b|×/g, '*')
    .replace(/\bdivided by\b|\bover\b|÷/g, '/')
    .replace(/\bplus\b|\badd\b|\band\b/g, '+')
    .replace(/\bminus\b|\btake away\b|\bless\b/g, '-')
    .replace(/\bmod(ulo)?\b/g, '%')
    .replace(/\bthe\b|\bof\b/g, ' ')
    .replace(/\bsine\b/g, 'sin').replace(/\bcosine\b/g, 'cos').replace(/\btangent\b/g, 'tan')
    .replace(/\blog(arithm)? base 10\b/g, 'log').replace(/\bnatural log\b/g, 'ln');
  const sub = /^subtract\s+(.+?)\s+from\s+(.+)$/.exec(s);
  if (sub) s = `(${sub[2]})-(${sub[1]})`;
  s = s.replace(/\s+/g, ' ').trim();
  if (!/^[\d\s.+\-*/^%()!a-z]+$/.test(s)) return null;
  if (/[a-z]{2,}/.test(s.replace(/\b(sqrt|cbrt|sin|cos|tan|ln|log|abs|pi|exp|round|floor|ceil)\b/g, ''))) return null;
  if (!/[+\-*/^%!]|sqrt|cbrt|sin|cos|tan|ln|log|abs/.test(s)) return null;
  return s;
}

export function calc(text) {
  const expr = mathFromSpeech(text);
  if (!expr) return null;
  try {
    const v = evaluate(expr);
    if (typeof v !== 'number' || Number.isNaN(v)) return null;
    return { expr, value: v };
  } catch { return null; }
}

// ---------------------------------------------------------------- units
const U = {}; // alias -> [kind, factor to base]
function def(kind, factor, ...names) { for (const n of names) U[n] = [kind, factor]; }
def('len', 0.001, 'mm', 'millimetre', 'millimetres', 'millimeter', 'millimeters');
def('len', 0.01, 'cm', 'centimetre', 'centimetres', 'centimeter', 'centimeters');
def('len', 1, 'm', 'metre', 'metres', 'meter', 'meters');
def('len', 1000, 'km', 'kilometre', 'kilometres', 'kilometer', 'kilometers', 'k');
def('len', 0.0254, 'in', 'inch', 'inches');
def('len', 0.3048, 'ft', 'foot', 'feet');
def('len', 0.9144, 'yd', 'yard', 'yards');
def('len', 1609.344, 'mi', 'mile', 'miles');
def('len', 1852, 'nautical mile', 'nautical miles');
def('mass', 1e-6, 'mg', 'milligram', 'milligrams');
def('mass', 0.001, 'g', 'gram', 'grams', 'gramme', 'grammes');
def('mass', 1, 'kg', 'kilo', 'kilos', 'kilogram', 'kilograms');
def('mass', 1000, 'tonne', 'tonnes', 'metric ton', 'metric tons');
def('mass', 0.028349523125, 'oz', 'ounce', 'ounces');
def('mass', 0.45359237, 'lb', 'lbs', 'pound', 'pounds');
def('mass', 6.35029318, 'st', 'stone', 'stones');
def('vol', 0.001, 'ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters');
def('vol', 0.01, 'cl', 'centilitre', 'centilitres');
def('vol', 1, 'l', 'litre', 'litres', 'liter', 'liters');
def('vol', 0.00492892, 'tsp', 'teaspoon', 'teaspoons');
def('vol', 0.0147868, 'tbsp', 'tablespoon', 'tablespoons');
def('vol', 0.0284131, 'fl oz', 'fluid ounce', 'fluid ounces');
def('vol', 0.25, 'cup', 'cups');
def('vol', 0.568261, 'pint', 'pints');
def('vol', 4.54609, 'gallon', 'gallons');
def('vol', 0.473176, 'us pint', 'us pints');
def('vol', 3.78541, 'us gallon', 'us gallons');
def('speed', 0.44704, 'mph', 'miles per hour', 'mile per hour');
def('speed', 0.277778, 'kph', 'km/h', 'kmh', 'kilometres per hour', 'kilometers per hour', 'km per hour');
def('speed', 1, 'm/s', 'metres per second', 'meters per second');
def('speed', 0.514444, 'knot', 'knots');
def('time', 1, 'second', 'seconds', 'sec', 'secs');
def('time', 60, 'minute', 'minutes', 'min', 'mins');
def('time', 3600, 'hour', 'hours', 'hr', 'hrs');
def('time', 86400, 'day', 'days');
def('time', 604800, 'week', 'weeks');
def('time', 2629800, 'month', 'months');
def('time', 31557600, 'year', 'years');
def('data', 1, 'byte', 'bytes');
def('data', 1e3, 'kb', 'kilobyte', 'kilobytes');
def('data', 1e6, 'mb', 'megabyte', 'megabytes');
def('data', 1e9, 'gb', 'gigabyte', 'gigabytes', 'gig', 'gigs');
def('data', 1e12, 'tb', 'terabyte', 'terabytes');
def('area', 1, 'square metre', 'square metres', 'square meter', 'square meters', 'sq m', 'm2');
def('area', 0.092903, 'square foot', 'square feet', 'sq ft');
def('area', 4046.86, 'acre', 'acres');
def('area', 10000, 'hectare', 'hectares');
def('area', 1e6, 'square kilometre', 'square kilometres', 'square kilometer', 'square kilometers', 'sq km');
def('area', 2589988, 'square mile', 'square miles');
def('energy', 4184, 'kcal', 'calorie', 'calories', 'kilocalorie', 'kilocalories');
def('energy', 1000, 'kj', 'kilojoule', 'kilojoules');
def('temp', 1, 'c', 'celsius', 'centigrade', 'degrees celsius', 'degrees c');
def('temp', 1, 'f', 'fahrenheit', 'degrees fahrenheit', 'degrees f');
def('temp', 1, 'kelvin');
const NAMES = Object.keys(U).sort((a, b) => b.length - a.length).map(n => n.replace(/[/]/g, '\\/'));
const UNIT_RE = `(${NAMES.join('|')})`;

function toC(v, u) { return /^f|fahrenheit/.test(u) ? (v - 32) * 5 / 9 : /kelvin/.test(u) ? v - 273.15 : v; }
function fromC(v, u) { return /^f|fahrenheit/.test(u) ? v * 9 / 5 + 32 : /kelvin/.test(u) ? v + 273.15 : v; }

export function isUnit(w) { return !!U[String(w).toLowerCase().trim()]; }

export function convertUnits(text) {
  let l = numberize(String(text).toLowerCase(), { loneOne: true }).replace(/[?]/g, '').replace(/,/g, '').replace(/°/g, ' degrees ').replace(/\s+/g, ' ').trim();
  l = l.replace(/^(convert|change|turn|what'?s|what is|whats|how much is|how many is)\s+/, '');
  let v, from, to, m;
  // 5 feet 10 (inches) / 12 stone 4 (pounds)
  if ((m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(feet|foot|ft)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:inches|inch|in)?\\s+(?:in|to|into)\\s+${UNIT_RE}$`).exec(l))) {
    v = Number(m[1]) * 0.3048 + Number(m[3]) * 0.0254; from = 'm'; to = m[4];
  } else if ((m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(stone|st)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:pounds|lbs|lb)?\\s+(?:in|to|into)\\s+${UNIT_RE}$`).exec(l))) {
    v = Number(m[1]) * 6.35029318 + Number(m[3]) * 0.45359237; from = 'kg'; to = m[4];
  } else if ((m = new RegExp(`^how many ${UNIT_RE} (?:are )?(?:in|is|are there in) (?:a |an |one )?(\\d+(?:\\.\\d+)?)?\\s*${UNIT_RE}$`).exec(l))) {
    v = m[2] ? Number(m[2]) : 1; from = m[3]; to = m[1];
  } else if ((m = new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s*(?:degrees\\s+)?${UNIT_RE}\\s+(?:in|to|into|as)\\s+(?:degrees\\s+)?${UNIT_RE}$`).exec(l))) {
    v = Number(m[1]); from = m[2]; to = m[3];
  } else if ((m = new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s+degrees\\s+(?:in|to|into)\\s+(?:degrees\\s+)?${UNIT_RE}$`).exec(l))) {
    v = Number(m[1]); to = m[2]; from = /^f|fahrenheit/.test(to) ? 'c' : 'f';
  } else return null;
  from = from.trim(); to = to.trim();
  const a = U[from], b = U[to];
  if (!a || !b || a[0] !== b[0]) return null;
  let out;
  if (a[0] === 'temp') out = fromC(toC(v, from), to);
  else out = v * a[1] / b[1];
  const nice = Math.abs(out) >= 100 ? fmtNum(out, 1) : Math.abs(out) >= 1 ? fmtNum(out, 2) : fmtNum(out, 4);
  const label = u => ({ c: 'degrees Celsius', f: 'degrees Fahrenheit', mph: 'miles per hour', kph: 'kilometres per hour', 'km/h': 'kilometres per hour' }[u] || u);
  let extra = '';
  if (to === 'feet' || to === 'foot' || to === 'ft') { const ft = Math.floor(out), inch = Math.round((out - ft) * 12); extra = inch ? ` That's ${ft} foot ${inch}.` : ''; }
  if (to === 'stone' || to === 'stones' || to === 'st') { const st = Math.floor(out), lb = Math.round((out - st) * 14); extra = lb ? ` That's ${st} stone ${lb}.` : ''; }
  return { value: out, text: `${fmtNum(v, 2)} ${label(from)} is ${nice} ${label(to)}.${extra}`, kind: a[0] };
}

// ---------------------------------------------------------------- currencies
export const CURRENCIES = {
  gbp: ['pound', 'pounds', 'quid', 'sterling', 'gbp', 'british pounds', '£'], eur: ['euro', 'euros', 'eur', '€'],
  usd: ['dollar', 'dollars', 'usd', 'us dollars', 'bucks', '$'], jpy: ['yen', 'jpy', 'japanese yen'], cad: ['canadian dollars', 'canadian dollar', 'cad'],
  aud: ['australian dollars', 'australian dollar', 'aud'], chf: ['swiss francs', 'swiss franc', 'francs', 'chf'], cny: ['yuan', 'renminbi', 'cny'],
  inr: ['rupees', 'rupee', 'inr', 'indian rupees'], sek: ['swedish krona', 'swedish kronor', 'sek'], nok: ['norwegian krone', 'norwegian kroner', 'nok'],
  dkk: ['danish krone', 'danish kroner', 'dkk'], pln: ['zloty', 'zlotys', 'pln'], try: ['lira', 'turkish lira', 'try'], nzd: ['new zealand dollars', 'nzd'],
  mxn: ['pesos', 'mexican pesos', 'mxn'], brl: ['reais', 'real', 'brazilian real', 'brl'], krw: ['won', 'korean won', 'krw'], hkd: ['hong kong dollars', 'hkd'],
  sgd: ['singapore dollars', 'sgd'], zar: ['rand', 'south african rand', 'zar'], thb: ['baht', 'thai baht', 'thb'], czk: ['koruna', 'czech koruna', 'czk'],
  huf: ['forint', 'hungarian forint', 'huf'], ils: ['shekels', 'shekel', 'ils'], php: ['philippine pesos', 'php'], idr: ['rupiah', 'idr'], myr: ['ringgit', 'myr'],
  ron: ['lei', 'romanian lei', 'ron'], isk: ['icelandic krona', 'isk'],
};
const CUR_ALIASES = Object.entries(CURRENCIES).flatMap(([code, names]) => names.map(n => [n, code])).sort((a, b) => b[0].length - a[0].length);
const CUR_RE = `(${CUR_ALIASES.map(([n]) => n.replace(/[$£€]/g, '\\$&')).join('|')})`;
export function currencyCode(word) { const w = String(word).toLowerCase().trim(); const hit = CUR_ALIASES.find(([n]) => n === w); return hit ? hit[1] : null; }

export function parseCurrency(text) {
  let l = numberize(String(text).toLowerCase(), { loneOne: true }).replace(/[?]/g, '').replace(/,/g, '').trim();
  l = l.replace(/([£$€])\s?(\d+(?:\.\d+)?)/g, '$2 $1');
  let m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${CUR_RE}\\s+(?:in|to|into)\\s+${CUR_RE}\\b`).exec(l);
  if (m) return { amount: Number(m[1]), from: currencyCode(m[2]), to: currencyCode(m[3]) };
  m = new RegExp(`(?:exchange rate|rate)\\s+(?:for |from |of )?${CUR_RE}\\s+(?:to|and|into|in)\\s+${CUR_RE}\\b`).exec(l);
  if (m) return { amount: 1, from: currencyCode(m[1]), to: currencyCode(m[2]) };
  m = new RegExp(`how many\\s+${CUR_RE}\\s+(?:is|are|for|in|to)\\s+(?:a |an |one )?(\\d+(?:\\.\\d+)?)?\\s*${CUR_RE}\\b`).exec(l);
  if (m) return { amount: m[2] ? Number(m[2]) : 1, from: currencyCode(m[3]), to: currencyCode(m[1]) };
  return null;
}

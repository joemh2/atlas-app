// Small shared helpers: DOM, text, numbers spoken as words, durations, dates and times.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const round = (n, d = 0) => { const f = 10 ** d; return Math.round(n * f) / f; };
export const fmtNum = (n, d = 2) => {
  if (!isFinite(n)) return String(n);
  const r = Math.abs(n) >= 1e15 || (Math.abs(n) < 1e-6 && n !== 0) ? Number(n.toPrecision(6)) : round(n, d);
  return r.toLocaleString('en-GB', { maximumFractionDigits: d });
};

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function fromDayKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 86400000); }

// ---------------------------------------------------------------- numbers said as words
const UNITS = { zero: 0, nought: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { hundred: 100, thousand: 1000, million: 1e6, billion: 1e9 };
const W = '(?:zero|nought|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)';
const SEQ = new RegExp(`\\b(?:an?\\s+(?=(?:hundred|thousand|million)\\b))?${W}(?:(?:\\s+|-)(?:and\\s+)?${W})*\\b`, 'gi');

export function wordsToNumber(str) {
  const words = str.toLowerCase().replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  let total = 0, cur = 0, seen = false, last = null; // last: 'unit' | 'teen' | 'tens' | 'scale'
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w in UNITS) {
      if (last === 'unit' || last === 'teen' || (last === 'tens' && UNITS[w] >= 10)) return null;
      cur += UNITS[w]; seen = true; last = UNITS[w] >= 10 ? 'teen' : 'unit';
    } else if (w in TENS) {
      if (last === 'unit' || last === 'teen' || last === 'tens') return null;
      cur += TENS[w]; seen = true; last = 'tens';
    } else if (w === 'a' || w === 'an') { if (words[i + 1] in SCALES) { cur += 1; last = 'unit'; } else return null; }
    else if (w in SCALES) {
      if (!cur) cur = 1;
      if (w === 'hundred') cur *= 100; else { total += cur * SCALES[w]; cur = 0; }
      seen = true; last = 'scale';
    } else if (w === 'and') continue;
    else return null;
  }
  return seen ? total + cur : null;
}

const HOURW = '(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const MINW = '(o\'?\s?clock|oh\s+(?:one|two|three|four|five|six|seven|eight|nine)|(?:twenty|thirty|forty|fifty)(?:[\s-](?:one|two|three|four|five|six|seven|eight|nine))?|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)';
// "at eleven thirty" -> "at 11:30", "at seven o'clock" -> "at 7:00"
export function timeWordsToDigits(t) {
  return t.replace(new RegExp(`\\b(at|by|for|until|till)\\s+${HOURW}\\s+${MINW}\\b`, 'gi'), (_, pre, h, m) => {
    const hh = wordsToNumber(h);
    const mm = /clock/i.test(m) ? 0 : /^oh/i.test(m) ? wordsToNumber(m.replace(/^oh\s+/i, '')) : wordsToNumber(m);
    return mm == null ? _ : `${pre} ${hh}:${String(mm).padStart(2, '0')}`;
  });
}

// "twenty five minutes and a half" -> "25 minutes and a half"; "two and a half" -> "2.5"
export function numberize(text, opts = {}) {
  let t = String(text).replace(SEQ, m => {
    if (!opts.loneOne && /^one$/i.test(m.trim())) return m;
    const n = wordsToNumber(m);
    return n == null ? m : String(n);
  });
  t = t.replace(/\b(\d+)\s+and\s+a\s+half\b/gi, (_, n) => String(Number(n) + 0.5));
  t = t.replace(/\b(\d+)\s+and\s+a\s+quarter\b/gi, (_, n) => String(Number(n) + 0.25));
  t = t.replace(/(\d),(\d{3})\b/g, '$1$2');
  return t;
}

export function parseAmount(s) {
  if (s == null) return null;
  s = String(s).trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (/^(a|an|one|single)$/.test(s)) return 1;
  if (/^(half|half a|half an)$/.test(s)) return 0.5;
  if (/^(a quarter|quarter)( of)?( a| an)?$/.test(s)) return 0.25;
  if (/^(a )?couple( of)?$/.test(s)) return 2;
  if (/^(a )?few$/.test(s)) return 3;
  if (/^(a )?dozen$/.test(s)) return 12;
  if (/^(a )?half dozen$/.test(s)) return 6;
  const n = wordsToNumber(s);
  return n;
}

// ---------------------------------------------------------------- durations
const DUR_UNIT = { s: 1, sec: 1, secs: 1, second: 1, seconds: 1, m: 60, min: 60, mins: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, day: 86400, days: 86400, week: 604800, weeks: 604800 };

// Seconds in a phrase like "10 minutes", "an hour and a half", "1h 30m", "half an hour". null if none.
export function parseDuration(text) {
  let l = numberize(String(text).toLowerCase(), { loneOne: true });
  let total = 0, found = false;
  const take = (re, fn) => { l = l.replace(re, (...m) => { total += fn(...m); found = true; return ' '; }); };
  take(/\bhalf an? hour\b|\bhalf hour\b/g, () => 1800);
  take(/\b(?:a )?quarter of an hour\b|\bquarter hour\b/g, () => 900);
  take(/\b(?:an?|1) (hour|minute|second|day|week) and a half\b/g, (_, u) => DUR_UNIT[u] * 1.5);
  take(/\b(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s|days?|weeks?)\b( and a half)?/g, (m, n, u, half) => (Number(n) + (half ? 0.5 : 0)) * DUR_UNIT[u]);
  take(/\b(?:a|an) (hour|minute|second|day|week)\b/g, (_, u) => DUR_UNIT[u]);
  take(/\b(?:a )?couple (?:of )?(hours|minutes|seconds|days)\b/g, (_, u) => 2 * DUR_UNIT[u]);
  take(/\b(?:a )?few (hours|minutes|seconds|days)\b/g, (_, u) => 3 * DUR_UNIT[u]);
  return found && total > 0 ? Math.round(total) : null;
}

export function fmtDur(sec, short = false) {
  sec = Math.max(0, Math.round(sec));
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  const parts = [];
  const add = (n, w) => n && parts.push(short ? `${n}${w[0]}` : `${n} ${w}${n === 1 ? '' : 's'}`);
  add(d, 'day'); add(h, 'hour'); add(m, 'minute');
  if (s && (!d && !h)) add(s, 'second');
  if (!parts.length) return short ? '0s' : '0 seconds';
  if (short) return parts.join(' ');
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0];
}

export function fmtClockLeft(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- dates and times
export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };
export function ordinalWordsToDigits(t) {
  return t.replace(/\b(twenty|thirty)[\s-](first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/gi, (_, a, b) => `${(a.toLowerCase() === 'twenty' ? 20 : 30) + ORD[b.toLowerCase()]}th`)
    .replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth)\b/gi, (_, w) => `${ORD[w.toLowerCase()]}th`);
}
const monthIndex = m => MONTHS.findIndex(x => x.startsWith(m.slice(0, 3).toLowerCase()));

export function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
export function fmtDateSpoken(d, withYear = false) {
  const wd = d.toLocaleDateString('en-GB', { weekday: 'long' });
  const mo = d.toLocaleDateString('en-GB', { month: 'long' });
  return `${wd} the ${ordinal(d.getDate())} of ${mo}${withYear ? ' ' + d.getFullYear() : ''}`;
}
export function fmtTime(d, h24 = false) {
  if (h24) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  let h = d.getHours() % 12 || 12; const m = d.getMinutes();
  return `${h}${m ? ':' + String(m).padStart(2, '0') : ''} ${d.getHours() < 12 ? 'am' : 'pm'}`;
}
export function relDay(d, now = new Date()) {
  const n = daysBetween(now, d);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1 && n < 7) return 'on ' + d.toLocaleDateString('en-GB', { weekday: 'long' });
  return 'on ' + d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
export function fmtWhen(d, now = new Date()) { return `${relDay(d, now)} at ${fmtTime(d)}`; }

function normAmPm(l) {
  return l
    .replace(/\b([ap])\.\s?m\.?(?=\s|$|[,!?])/g, '$1m')
    .replace(/\b([ap])\s(m)(?=\s|$|[,.!?])/g, '$1m')
    .replace(/\b(at|by|for)\s+(\d{1,2})\.(\d\d)\b/g, '$1 $2:$3')
    .replace(/\b(\d{1,2})\.(\d\d)\s*([ap]m)\b/g, '$1:$2$3')
    .replace(/(\d)\s+([ap]m)\b/g, '$1$2');
}

const PART_HOUR = { morning: 9, afternoon: 14, evening: 19, night: 21 };

// Find a date/time in text. Returns {date, spans:[[start,end]...], dur, text} or null.
// spans index into the returned .text (lower-case, numbers as digits) which keeps the input's length
// when the input is already lower-case with digits.
export function extractWhen(input, now = new Date(), opts = {}) {
  const l = normAmPm(ordinalWordsToDigits(numberize(timeWordsToDigits(String(input).toLowerCase()), { loneOne: true })));
  const spans = [];
  const mark = m => spans.push([m.index, m.index + m[0].length]);
  let day = null, hour = null, min = 0, ampm = null, part = null, dur = null;

  let m = /\bin\s+((?:(?:\d+(?:\.\d+)?|an?|half an?|a couple of|a few)\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?)(?:\s+and\s+(?:a half|\d+\s*(?:minutes?|mins?|seconds?|secs?)))?\s*)+)/.exec(l);
  if (m) { const s = parseDuration(m[1]); if (s) { mark(m); dur = s; } }

  m = /\b(the day after tomorrow|today|tonight|tomorrow(?:\s+(morning|afternoon|evening|night))?|this\s+(morning|afternoon|evening))\b/.exec(l);
  if (m) {
    mark(m);
    const w = m[1];
    day = w.startsWith('the day after') ? addDays(now, 2) : w.startsWith('tomorrow') ? addDays(now, 1) : new Date(now);
    part = m[2] || m[3] || (w === 'tonight' ? 'evening' : null);
  }
  if (!day && (m = /\b(?:on\s+|next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:\s+(morning|afternoon|evening|night))?\b/.exec(l))) {
    mark(m);
    let diff = (DAYS.indexOf(m[1]) - now.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    day = addDays(now, diff);
    part = m[2] || part;
  }
  if (!day && (m = new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MON_RE}\\b|\\b(?:on\\s+)?${MON_RE}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(l))) {
    mark(m);
    const dn = Number(m[1] || m[4]), mon = monthIndex(m[2] || m[3]);
    let d = new Date(now.getFullYear(), mon, dn);
    if (startOfDay(d) < startOfDay(now)) d = new Date(now.getFullYear() + 1, mon, dn);
    day = d;
  } else if (!day && (m = /\bon\s+the\s+(\d{1,2})(?:st|nd|rd|th)\b/.exec(l))) {
    mark(m);
    let d = new Date(now.getFullYear(), now.getMonth(), Number(m[1]));
    if (startOfDay(d) < startOfDay(now)) d = new Date(now.getFullYear(), now.getMonth() + 1, Number(m[1]));
    day = d;
  }

  const H = '(\\d{1,2})';
  const NOT_AMOUNT = '(?!\\s*(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|weeks?|kg|kilos?|g|grams?|%|percent|degrees|calories|kcal|pounds?|quid|euros?|dollars?|times|people|cups?|glasses))';
  const tries = [
    [/\b(?:at\s+)?(noon|midday|midnight)\b/, x => { hour = x[1] === 'midnight' ? 0 : 12; ampm = 'fixed'; }],
    [new RegExp(`\\b(?:at\\s+)?half\\s+past\\s+${H}\\b`), x => { hour = +x[1]; min = 30; }],
    [new RegExp(`\\b(?:at\\s+)?(?:a\\s+)?quarter\\s+past\\s+${H}\\b`), x => { hour = +x[1]; min = 15; }],
    [new RegExp(`\\b(?:at\\s+)?(?:a\\s+)?quarter\\s+to\\s+${H}\\b`), x => { hour = (+x[1] + 11) % 12 || 12; min = 45; }],
    [new RegExp(`\\b(?:at\\s+)?(\\d{1,2})\\s+(?:minutes\\s+)?past\\s+${H}\\b`), x => { hour = +x[2]; min = +x[1]; }],
    [new RegExp(`\\b(?:at\\s+)?(\\d{1,2})\\s+(?:minutes\\s+)?to\\s+${H}\\b${NOT_AMOUNT}`), x => { hour = (+x[2] + 11) % 12 || 12; min = 60 - +x[1]; }],
    [/\b(?:at\s+|by\s+|for\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?\b/, x => { hour = +x[1]; min = +x[2]; ampm = x[3] || null; }],
    [/\b(?:at\s+|by\s+|for\s+)?(\d{1,2})\s*(am|pm)\b/, x => { hour = +x[1]; ampm = x[2]; }],
    [new RegExp(`\\b(?:at|by)\\s+(\\d{1,2})(?:\\s+o'?\\s?clock)?\\b${NOT_AMOUNT}`), x => { hour = +x[1]; }],
    [/\b(\d{1,2})\s+o'?\s?clock\b/, x => { hour = +x[1]; }],
  ];
  for (const [re, fn] of tries) { const x = re.exec(l); if (x) { fn(x); mark(x); break; } }
  for (const re of [/\b(?:in the|this) (morning|afternoon|evening)\b/, /\bat (night)\b/]) {
    const x = re.exec(l);
    if (x) { part = part || x[1]; if (!spans.some(([a, b]) => x.index >= a && x.index < b)) mark(x); }
  }

  if (dur && hour == null && !day) return { date: new Date(now.getTime() + dur * 1000), spans, dur, text: l };
  if (hour == null && !day && !part) return null;
  if (hour != null && (hour > 23 || min > 59)) return null;

  if (hour == null) {
    const base = new Date(day || now);
    base.setHours(PART_HOUR[part] ?? (opts.defaultHour ?? 9), 0, 0, 0);
    if (base <= now) {
      if (!day) base.setDate(base.getDate() + 1);
      else if (daysBetween(now, base) === 0) return { date: new Date(now.getTime() + 3600e3), spans, text: l };
    }
    return { date: base, spans, dateOnly: !part, text: l };
  }

  let h = hour;
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  let cands;
  if (ampm || h === 0 || h > 12) cands = [h];
  else if (part === 'evening' || part === 'afternoon' || part === 'night') cands = [h === 12 ? 12 : h + 12];
  else if (part === 'morning') cands = [h === 12 ? 0 : h];
  else if (opts.preferAm) cands = [h === 12 ? 12 : h];
  else if (day) cands = [h >= 7 && h <= 11 ? h : h === 12 ? 12 : h + 12];
  else cands = [h, h === 12 ? 0 : h + 12];
  let best = null;
  for (const hh of cands) {
    const d = new Date(day || now);
    d.setHours(hh, min, 0, 0);
    if (!day && d <= now) d.setDate(d.getDate() + 1);
    if (!best || d < best) best = d;
  }
  return { date: best, spans, text: l };
}

export function removeSpans(text, spans) {
  let out = text;
  [...spans].sort((a, b) => b[0] - a[0]).forEach(([a, b]) => { out = out.slice(0, a) + ' ' + out.slice(b); });
  return out.replace(/\s+/g, ' ').trim();
}

// Find a calendar date in text (for countdowns): "25 december", "christmas", "friday", "the 3rd"
export function findDate(input, now = new Date()) {
  const l = ordinalWordsToDigits(numberize(String(input).toLowerCase(), { loneOne: true }));
  const y = now.getFullYear();
  const next = (mon, d) => { let x = new Date(y, mon, d); if (startOfDay(x) < startOfDay(now)) x = new Date(y + 1, mon, d); return x; };
  const named = [
    [/\bchristmas eve\b/, () => next(11, 24), 'Christmas Eve'], [/\b(christmas|xmas)( day)?\b/, () => next(11, 25), 'Christmas'], [/\bboxing day\b/, () => next(11, 26), 'Boxing Day'],
    [/\bnew year'?s eve\b/, () => next(11, 31), "New Year's Eve"], [/\bnew year'?s?( day)?\b/, () => next(0, 1), 'New Year'], [/\bhalloween\b/, () => next(9, 31), 'Halloween'],
    [/\bvalentine'?s?( day)?\b/, () => next(1, 14), "Valentine's Day"], [/\bbonfire night|guy fawkes\b/, () => next(10, 5), 'Bonfire Night'],
    [/\bst\.? patrick'?s( day)?\b/, () => next(2, 17), "St Patrick's Day"], [/\beaster( sunday)?\b/, () => { let e = easter(y); if (startOfDay(e) < startOfDay(now)) e = easter(y + 1); return e; }, 'Easter'],
    [/\b(the )?weekend\b/, () => { const d = (6 - now.getDay() + 7) % 7; return addDays(now, d === 0 && now.getDay() === 6 ? 0 : d); }, 'the weekend'],
  ];
  for (const [re, fn, label] of named) if (re.test(l)) return { date: fn(), label };
  const w = extractWhen(l, now);
  if (w && (w.spans.length)) return { date: startOfDay(w.date), label: null };
  return null;
}

export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    L = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * L) / 451), month = Math.floor((h + L - 7 * m + 114) / 31), day = ((h + L - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

// text for the voice: no markdown, no symbols that sound odd when read out
export function speakable(s) {
  return String(s)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\*\*|__|`|#+\s/g, '')
    .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'the link')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s*[-•]\s+/g, '. ')
    .replace(/\bkcal\b/g, 'calories')
    .replace(/(\d)\s?°C\b/g, '$1 degrees')
    .replace(/(\d)\s?°F\b/g, '$1 degrees Fahrenheit')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitSentences(text) {
  const out = [];
  let cur = '';
  const t = String(text);
  for (let i = 0; i < t.length; i++) {
    const c = t[i], next = t[i + 1];
    cur += c;
    const end = (/[.!?]/.test(c) && (next === undefined || /\s/.test(next))) || (/[;:]/.test(c) && next !== undefined && /\s/.test(next)) || c === '\n';
    if (end) { if (cur.trim()) out.push(cur.trim()); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  const merged = [];
  for (const s of out) {
    // a short first sentence goes out on its own (it's spoken soonest); later short ones join the next
    if (merged.length > 1 && (merged.at(-1).length < 28 || s.length < 8)) merged[merged.length - 1] += ' ' + s;
    else merged.push(s);
  }
  return merged;
}

// distance in km between two points on Earth
export function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371, r = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// After an answer, without the name: is this a follow-up for ATLAS (a question or a request), or a reaction or talk to
// someone else ("haha nice", "yeah I know", the TV)? The same rule the PC's ear uses.
const FOLLOWY = /^(what|what's|whats|who|who's|whose|when|when's|where|where's|why|how|how's|which|can you|could you|would you|will you|can i|could i|should i|should we|do you|did you|are you|is it|is there|are there|tell|play|set|give|show|find|search|look up|check|read|turn|make|add|put|open|close|start|stop|pause|resume|skip|next|previous|go back|repeat|remind|call|ring|text|send|email|message|book|switch|mute|unmute|louder|quieter|volume|and|also|then|what about|how about|actually|thanks|thank you|cheers|cancel|never mind|nevermind|again|one more|another|delete|remove|change|move|save|note|write|translate|define|explain|calculate|convert|take|get|join|leave|order|schedule|wake|shut|restart|launch|run|install|download|share|copy|clear|lock|dim|please)\b/;
// a bare greeting or reaction ("Hello?", "What?", "Really?") isn't a follow-up for ATLAS (same list as the PC's ear.py)
const REACTION = /^(?:(?:hello|hallo|hullo|hi|hiya|hey|oi|yo|what|huh|eh|sorry|pardon|really|seriously|yeah|yes|no|right|ok|okay|you what|for real|is it|are you|did you|you sure|honestly|why|why not|how come|what's that|who's that|who is it|what was that|where|when)(?: (?:there|mate|bro|man|guys|then|now))?)$/;
const normWords = s => String(s || '').toLowerCase().replace(/[^\w\s']/g, ' ').replace(/\s+/g, ' ').trim();
export function forMe(text) {
  const t = String(text || '').trim(), n = normWords(t);
  if (!n || REACTION.test(n)) return false;
  return /\?$/.test(t) || FOLLOWY.test(n);
}

// Wake phrases made only of everyday words ("hello", "hey there") are ignored with Strict wake word on (as on the PC).
const EVERYDAY = new Set(`hello hallo hullo hi hiya hey heya yo oi ok okay alright right yes yeah yep yup no nope nah sure fine cool nice great good
thanks thank cheers please sorry pardon excuse me listen look wait stop go come here there now then just well so um uh er
erm ah oh ooh wow mate bro dude man guys girl boy babe love buddy pal boss sir mum mom dad you your i i'm im me my we us our
he she it it's its they them him her this that what who how why when where which the a an and or but if of to in on at by
for with from up down out off over about like get got let let's lets see say tell know think want need make take give put
do does did done is are was be been can could would will shall should may might must have has had morning evening night
afternoon day today time home phone good hello there everyone everybody all one two some any not don't can't`.split(/\s+/));
export function everyday(phrase) {
  const w = String(phrase || '').toLowerCase().match(/[a-z']+/g) || [];
  return w.length > 0 && w.every(x => EVERYDAY.has(x));
}
const FILLER_WORDS = new Set(['hey', 'ok', 'okay', 'hi', 'yo', 'um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'so', 'oh', 'and', 'right', 'well']);
export function wakePhrases(name = 'atlas', extra = [], strict = true) {
  const n = normWords(name) || 'atlas';
  const ph = new Set([n, `${n}'s`, `hey ${n}`, `ok ${n}`, `okay ${n}`, `hi ${n}`, `yo ${n}`]);
  for (const x of extra || []) {
    const e = normWords(x);
    if (e && e !== 'wake up' && (!strict || e.split(' ').includes(n) || (e.length >= 4 && !everyday(e)))) ph.add(e);
  }
  if (n === 'atlas') {
    for (const x of ['atlus', 'atlis', 'atless', 'atlass', 'hey atlus']) ph.add(x);
    if (!strict) for (const x of ['hey at last', 'ok at last', 'okay at last', 'hey outlast']) ph.add(x);
  }
  return [...ph].sort((a, b) => b.length - a.length);
}
// "Atlas, lights off" -> { phrase: 'atlas', rest: 'lights off' }. Whole words only, and the name first (at most one
// word other than "hey", "um"... before it), so "I read about Atlas" and "they at last" don't count.
export function matchWakeText(text, phrases) {
  const t = normWords(text);
  if (!t) return null;
  const padded = ` ${t} `;
  let best = null;
  for (const ph of phrases) {
    const i = padded.indexOf(` ${ph} `);
    if (i < 0) continue;
    const before = t.slice(0, i).split(' ').filter(Boolean);
    if (before.length > 2 || before.filter(w => !FILLER_WORDS.has(w)).length > 1) continue;
    if (!best || i < best.i) best = { i, ph };
  }
  if (!best) return null;
  return { phrase: best.ph, rest: t.slice(best.i + best.ph.length).trim() };
}

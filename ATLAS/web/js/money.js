// Money: what you spend, weekly budgets and who owes who. Works on the phone with the PC off; the PC's money tool
// (plus.py) reads and writes the same lists ('spending', 'budgets', 'ious'), so either one can log it.
import { store } from './store.js';

// the same categories as plus.py
const CATS = {
  'eating out': "lunch dinner breakfast brunch takeaway takeout mcdonalds mcdonald's maccies kfc pizza nandos nando's coffee starbucks costa greggs snack snacks meal restaurant burger chippy subway deliveroo ubereats dominos domino's wagamama pret sandwich kebab chinese indian curry",
  'groceries': "tesco sainsburys sainsbury's asda aldi lidl morrisons waitrose coop co-op iceland groceries supermarket food",
  'transport': "train trains bus tube uber taxi cab petrol fuel diesel parking oyster travel railcard tfl bolt",
  'games': "steam game games xbox playstation psn nintendo fortnite vbucks v-bucks skins skin gamepass dlc fifa riot valorant",
  'going out': "pub drinks beer beers pint pints cinema club bar bowling concert gig tickets ticket",
  'shopping': "clothes trainers amazon shoes hoodie jd nike adidas shirt jeans jacket ebay argos currys gift present",
  'bills': "bill bills subscription netflix spotify gym rent electric electricity gas internet broadband phone contract insurance council disney prime",
};
export function category(what) {
  const w = ` ${String(what || '').toLowerCase().replace(/[^\w' -]/g, ' ')} `;
  for (const [cat, words] of Object.entries(CATS)) if (words.split(' ').some(k => w.includes(` ${k} `))) return cat;
  return 'other';
}

// 'games', 'takeaways', 'eating out' -> the category (for budgets and "how much on X")
export function categoryNamed(name) {
  const n = String(name || '').toLowerCase().trim();
  if (CATS[n] || n === 'other') return n;
  let c = category(n);
  if (c === 'other' && n.endsWith('s')) c = category(n.slice(0, -1));
  return c;
}

// "£12.50", "12 quid", "a tenner", "20 pounds", "12.50", "fifty p" -> pounds (a number), or null
export function parseMoney(text) {
  const t = String(text || '').toLowerCase().trim().replace(/,/g, '');
  const named = { 'a tenner': 10, tenner: 10, 'a fiver': 5, fiver: 5, 'a quid': 1, 'a pound': 1, 'a score': 20, 'a grand': 1000, 'a ton': 100, 'a pony': 25, 'a monkey': 500 };
  if (named[t] != null) return named[t];
  let m = /^£\s?(\d+(?:\.\d{1,2})?)(?:\s*(?:quid|pounds?|gbp))?$/.exec(t) || /^(\d+(?:\.\d{1,2})?)\s*(?:quid|pounds?|gbp|£)$/.exec(t);
  if (m) return Number(m[1]);
  m = /^(\d+)\s*(?:pounds?|quid)\s*(?:and\s*)?(\d{1,2})(?:\s*p(?:ence)?)?$/.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) / 100;
  m = /^(\d+)\s*(?:p|pence)$/.exec(t);
  if (m) return Number(m[1]) / 100;
  m = /^(\d+\.\d{1,2})$/.exec(t);   // "12.50": clearly money in "I spent 12.50"
  if (m) return Number(m[1]);
  m = /^(\d+)$/.exec(t);
  if (m) return Number(m[1]);
  return null;
}

export const pounds = p => {
  const v = (p || 0) / 100;
  return '£' + (Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
};

export function weekStart(now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export function periodRange(period = 'week', now = new Date()) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const p = String(period || 'week').toLowerCase();
  if (p === 'today') return [day, now, 'today'];
  if (p === 'yesterday') { const y = new Date(day); y.setDate(y.getDate() - 1); return [y, day, 'yesterday']; }
  if (p === 'last week') { const ws = weekStart(now), a = new Date(ws); a.setDate(a.getDate() - 7); return [a, ws, 'last week']; }
  if (p === 'this month' || p === 'month') return [new Date(day.getFullYear(), day.getMonth(), 1), now, 'this month'];
  if (p === 'last month') return [new Date(day.getFullYear(), day.getMonth() - 1, 1), new Date(day.getFullYear(), day.getMonth(), 1), 'last month'];
  if (p === 'this year' || p === 'year') return [new Date(day.getFullYear(), 0, 1), now, 'this year'];
  return [weekStart(now), now, 'this week'];
}

function spentBetween(a, b, cat = null) {
  return (store.d.spending || []).filter(s => s.t >= +a && s.t < +b && (!cat || s.cat === cat)).reduce((n, s) => n + (s.amount || 0), 0);
}

function budgetLine(cat) {
  const b = store.d.budgets || {}, ws = weekStart(), now = new Date();
  for (const key of [cat, 'all']) {
    const lim = b[key];
    if (!lim) continue;
    const used = spentBetween(ws, now, key === 'all' ? null : key);
    const name = key === 'all' ? 'your weekly budget' : `your ${key} budget`;
    if (used > lim) return ` That's ${pounds(used - lim)} over ${name} this week.`;
    if (used >= lim * 0.8) return ` That's ${pounds(used)} of ${name} this week, ${pounds(lim - used)} left.`;
  }
  return '';
}

export function logSpend(amount, what = '') {
  const p = Math.round(amount * 100);
  if (!(p > 0) || p > 1e7) return "That amount doesn't look right.";
  const cat = category(what);
  store.add('spending', { amount: p, what: String(what || '').slice(0, 80), cat });
  return `Logged ${pounds(p)}${what ? ' on ' + what : ''}${cat !== 'other' ? ` (${cat})` : ''}.` + budgetLine(cat);
}

export function undoSpend() {
  const last = (store.d.spending || []).at(-1);
  if (!last) return "There's nothing logged.";
  store.remove('spending', last.id);
  return `Removed ${pounds(last.amount)}${last.what ? ' on ' + last.what : ''}.`;
}

export function setBudget(amount, cat = '') {
  let c = String(cat || '').toLowerCase().trim();
  c = !c || /^(all|everything|total|overall|in total)$/.test(c) ? 'all' : categoryNamed(c);
  const p = Math.round((amount || 0) * 100);
  store.update('budgets', b => { if (p > 0) b[c] = p; else delete b[c]; });
  return p > 0 ? `Your ${c === 'all' ? 'weekly budget' : c + ' budget'} is ${pounds(p)} a week. I'll tell you when you're getting close.`
    : `Removed your ${c === 'all' ? 'weekly' : c} budget.`;
}

export function summary(period = 'week', cat = null) {
  const [a, b, label] = periodRange(period);
  const items = (store.d.spending || []).filter(s => s.t >= +a && s.t < +b && (!cat || s.cat === cat));
  const by = {};
  for (const s of items) by[s.cat || 'other'] = (by[s.cat || 'other'] || 0) + (s.amount || 0);
  const total = items.reduce((n, s) => n + (s.amount || 0), 0);
  if (!items.length) return { text: `You haven't logged any spending ${label}${cat ? ' on ' + cat : ''}. Say something like "I spent £12 on lunch".` };
  const rows = Object.entries(by).sort((x, y) => y[1] - x[1]);
  const budgets = store.d.budgets || {};
  const lines = rows.map(([c, v]) => [c[0].toUpperCase() + c.slice(1), pounds(v)]);
  if (label === 'this week') for (const [k, v] of Object.entries(budgets)) lines.push([`Budget: ${k === 'all' ? 'everything' : k}`, `${pounds(k === 'all' ? total : (by[k] || 0))} of ${pounds(v)}`]);
  const top = rows.slice(0, 2).map(([c, v]) => `${pounds(v)} on ${c}`).join(' and ');
  return { text: `You've spent ${pounds(total)} ${label}${cat ? ' on ' + cat : ''}${rows.length > 1 && !cat ? `, most of it ${top}` : ''}.`, card: { type: 'kv', title: `Spent ${label}: ${pounds(total)}`, rows: lines } };
}

// IOUs ------------------------------------------------------------------------------------------
const nameOf = s => String(s || '').trim().replace(/\b\w/g, c => c.toUpperCase());
function balance(who) {
  let n = 0;
  for (const x of store.d.ious || []) if (!x.settled && x.who.toLowerCase() === who.toLowerCase()) n += x.dir === 'owes_me' ? x.amount : -x.amount;
  return n;
}
function balanceLine(who) {
  const n = balance(who), w = nameOf(who);
  return n > 0 ? `${w} owes you ${pounds(n)} in all.` : n < 0 ? `You owe ${w} ${pounds(-n)} in all.` : `You and ${w} are square.`;
}

export const iouWith = who => balanceLine(String(who || '').replace(/^my /, ''));

export function addIou(who, amount, dir, what = '') {
  const p = Math.round(amount * 100);
  if (!who || !(p > 0)) return null;
  store.add('ious', { who: nameOf(who), amount: p, dir, what: String(what || '').slice(0, 80), settled: false });
  return (dir === 'owes_me' ? `Noted: ${nameOf(who)} owes you ${pounds(p)}${what ? ' for ' + what : ''}.` : `Noted: you owe ${nameOf(who)} ${pounds(p)}${what ? ' for ' + what : ''}.`)
    + (Math.abs(balance(who)) !== p ? ' ' + balanceLine(who) : '');
}

export function settle(who, amount, dir) {
  let left = amount ? Math.round(amount * 100) : null, found = false;
  store.update('ious', arr => {
    for (const x of arr) {
      if (x.settled || x.who.toLowerCase() !== who.toLowerCase() || x.dir !== dir) continue;
      found = true;
      if (left == null || left >= x.amount) { if (left != null) left -= x.amount; x.settled = true; }
      else if (left > 0) { x.amount -= left; left = 0; }
    }
  });
  if (!found) return dir === 'owes_me' ? `${nameOf(who)} doesn't owe you anything that I know of.` : `You don't owe ${nameOf(who)} anything that I know of.`;
  return balanceLine(who);
}

export function iouSummary(only = null) {
  const tot = {};
  for (const x of store.d.ious || []) if (!x.settled) { const k = x.who.toLowerCase(); tot[k] = (tot[k] || 0) + (x.dir === 'owes_me' ? x.amount : -x.amount); }
  const owed = Object.entries(tot).filter(([, v]) => v > 0), owe = Object.entries(tot).filter(([, v]) => v < 0);
  const list = arr => arr.map(([k, v]) => `${nameOf(k)} ${pounds(Math.abs(v))}`).join(', ');
  const parts = [];
  if (only !== 'i_owe') parts.push(owed.length ? `Owed to you: ${list(owed)}.` : 'Nobody owes you anything.');
  if (only !== 'owes_me') parts.push(owe.length ? `You owe: ${list(owe)}.` : "You don't owe anyone.");
  return parts.join(' ');
}


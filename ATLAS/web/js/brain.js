// Understands what you say: built-in skills first, then the AI model on your computer.
import { api, isHost } from './api.js';
import { store } from './store.js';
import { voice } from './voice.js';
import { ui } from './ui.js';
import { buildSkills, YES, NO } from './skills.js';
import { solo } from './solo.js';
import { numberize, fmtDateSpoken, fmtTime, extractWhen, parseDuration, cap, pick, fmtWhen, fmtDur } from './util.js';

export const DEFAULT_CHIPS = ['Brief me', 'System status', "What's on my screen?", 'Next buses', 'Run diagnostics', 'Lights off'];

// The heart of a command, matching the PC's version, so learned fixes apply however it's phrased.
const FILLER = /\b(please|pls|could you|can you|would you|will you|for me|atlas|hey|ok|okay|right now|now|thanks|thank you|cheers|sir|ma'?am|mate|just|go ahead and)\b/g;
export const normPhrase = s => String(s || '').toLowerCase().replace(/\u2019/g, "'").replace(/[^\w\s%'+-]/g, ' ').replace(FILLER, ' ').split(/\s+/).filter(Boolean).join(' ').slice(0, 120);
// When the AI is there, only these instant, mechanical commands are answered by the built-in shortcuts; everything
// else goes to the AI, the way Discord and phone calls always have (smarter: it reads what you actually meant).
// Settings > "Let the AI answer everything else" switches back to all the shortcuts.
const INSTANT = new Set(['call-atlas', 'undo-last', 'diagnostic', 'guest-on', 'guest-off', 'scan-receipt', 'geo-remind', 'set-home', 'stop', 'repeat', 'sleep', 'wake', 'handsfree', 'mute', 'unmute', 'speed', 'voice-change', 'theme', 'listening',
  'settings', 'connect', 'myname', 'units', 'homecity', 'goal', 'birthday',
  'upgrade-feature', 'upgrade-rollback', 'upgrade-undo', 'upgrade-reset', 'upgrade-fix', 'upgrade-list', 'upgrade',
  'time', 'date', 'dayof', 'time-in', 'timer-query', 'timer-cancel', 'timer-add', 'timer', 'stopwatch', 'focus', 'alarm-list',
  'alarm-cancel', 'alarm', 'snooze',
  'shop-add', 'todo-add', 'shop-read', 'todo-read', 'tick', 'list-remove', 'list-clear', 'list-create', 'list-add', 'list-read',
  'list-delete', 'list-names', 'note-add', 'note-empty', 'note-read', 'note-del', 'note-clear',
  'ring', 'contact-add', 'call', 'text', 'email', 'callme', 'callme-phone',
  'kcal-query', 'protein-query', 'food-log-read', 'food-undo', 'food-clear', 'kcal-custom', 'kcal-lookup', 'water', 'weight',
  'weight-query', 'food-log', 'scan-food', 'fridge-chef', 'look', 'read', 'screen', 'screenshot', 'camera',
  'pc-lock', 'pc-power', 'pc-cancel-shutdown', 'volume', 'media', 'battery', 'location', 'ip', 'torch',
  'drive-start', 'drive-stop', 'drive-far', 'open', 'folder', 'maps', 'shortcut', 'calc', 'tip', 'units-convert', 'breathe',
  'alarm-listen', 'park', 'park-find', 'park-meter', 'park-clear', 'iou-settle', 'iou-add', 'iou-one', 'iou-list', 'spend-undo', 'spend',
  'spend-summary', 'budget', 'dictate', 'scribe']);
// on the phone these act on the phone itself (the AI's versions act on the PC): "play ..." opens it here
const DEVICE_ONLY = new Set(['play', 'search']);
// 4.6: with the PC's AI there, it answers nearly everything, so it follows what you actually mean. Only these stay
// built-in: controls for ATLAS itself and things only this device can do (its torch, camera, location)...
const ALWAYS = new Set(['call-atlas', 'only-me', 'all-ears', 'undo-last', 'diagnostic', 'guest-on', 'guest-off', 'scan-receipt', 'geo-remind', 'set-home', 'stop', 'repeat', 'sleep', 'wake', 'handsfree', 'mute', 'unmute', 'speed', 'voice-change', 'theme', 'listening',
  'settings', 'connect', 'torch', 'camera', 'look', 'scan-food', 'fridge-chef', 'screenshot', 'park', 'park-find', 'park-meter', 'park-clear',
  'drive-start', 'drive-stop', 'drive-far', 'location', 'breathe', 'dictate', 'scribe', 'upgrade-undo', 'upgrade-rollback', 'upgrade-reset']);
// ...short, plain commands where a second's wait would annoy ("pause", "volume up", "set a timer for 5 minutes")...
const SHORT = new Set(['time', 'date', 'dayof', 'time-in', 'timer-query', 'timer-cancel', 'timer-add', 'timer', 'stopwatch', 'focus',
  'alarm-list', 'alarm-cancel', 'alarm', 'snooze', 'volume', 'media', 'pc-lock', 'pc-cancel-shutdown', 'battery', 'ip', 'calc', 'units-convert', 'tip',
  'myname', 'units', 'homecity', 'goal', 'birthday', 'contact-add']);
// ...food and health logging (the AI has no tool for those), and on the phone what opens the phone's own apps
const LOGS = new Set(['kcal-query', 'protein-query', 'food-log-read', 'food-undo', 'food-clear', 'kcal-custom', 'kcal-lookup', 'water', 'weight', 'weight-query', 'food-log']);
const PHONE_ACTS = new Set(['call', 'text', 'email', 'open', 'maps', 'callme-phone', 'ring']);
// guest mode on the PC: only harmless controls stay built in; everything else goes to the server, which limits it
const GUEST_OK = new Set(['stop', 'mute', 'unmute', 'volume', 'media', 'time', 'date', 'time-in', 'timer', 'timer-query', 'timer-cancel', 'calc', 'units-convert', 'guest-on', 'guest-off']);
const guestHere = () => isHost && !!store.d.guestmode?.on;
const builtIn = (name, words) => ALWAYS.has(name) || (SHORT.has(name) && words <= 7) || (LOGS.has(name) && words <= 12)
  || (!isHost && (PHONE_ACTS.has(name) || DEVICE_ONLY.has(name)));
// a quick command's reply that means it couldn't do what it guessed you meant
const WEAK = /^(sorry\b|i don'?t (have|know|see|understand)|i couldn'?t|i can'?t find|i didn'?t (catch|understand|get)|there'?s no |no (contact|number|such)|which (one|list|contact)|i'?m not sure)/i;
const PRONOUN = /^(?:please |can you |could you )?(?:add|put|stick|pop|note( down)?|save|write( down)?|remember|jot( down)?) (?:it|that|this|them|those|these)\b/;
const weakReply = r => { const t = typeof r === 'string' ? r : r && !r.card && !r.pending ? (r.text || '') : ''; return !!t && WEAK.test(t.trim()); };
const CHATTY = new Set(['greet', 'thanks', 'howareyou', 'identity', 'help', 'joke', 'fact', 'coin', 'dice', 'random-number', 'choose', 'rps']);

export function createBrain(A) {
  const skills = buildSkills(A);
  const P = () => store.d.profile;
  const hon = () => { const h = P().hon; if (h === 'none') return ''; if (h === 'name') return P().name ? ', ' + P().name : ''; return ', ' + (h || 'sir'); };

  const brain = {
    pending: null, last: null, history: [], skills,

    clean(raw) {
      let t = String(raw).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
      const nm = (P().assistant || 'atlas').toLowerCase().replace(/[^a-z0-9 ]/g, '');
      const wake = new RegExp(`^(?:(?:hey|hi|ok|okay|yo|hello|oi)[, ]+)?(?:${nm}|at last)\\b[,!.:]?\\s*`, 'i');
      if (wake.test(t) && t.replace(wake, '').trim()) t = t.replace(wake, '');
      for (let i = 0; i < 3; i++) {
        t = t.replace(/^(?:please|kindly|could you please|can you please|could you|can you(?! (?:see|hear)\b)|would you|will you|i want you to|i need you to|i'?d like you to|i would like you to|go ahead and|quickly|just)\s+/i, '');
      }
      if (t.split(' ').length > 2) t = t.replace(/[,]?\s+(please|for me|thanks|thank you|mate|cheers|atlas)[.!?]*$/i, '');
      t = t.replace(/[.!?,;:]+$/, '').trim();
      return t;
    },

    async handle(raw, opts = {}) {
      const source = opts.source || 'text';
      const t = this.clean(raw);
      if (!t) return null;
      const meEl = source !== 'routine' && source !== 'pending' && !opts.quiet ? ui.addMe(String(raw).trim()) : null;
      const n = numberize(t);
      // signal/rid/onEvent: the wake word can take an answer back if you carry on talking (see onEar in app.js)
      const ctx = { raw, t, n, l: n.toLowerCase(), source, last: this.last, history: this.history, meEl, signal: opts.signal, rid: opts.rid, onEvent: opts.onEvent };
      A.setThinking(true);
      const local = () => opts.onEvent?.({ type: 'local' });  // handled here: too late to take it back (app.js earHold)
      try {
        if (guestHere()) {
          this.pending = null;
          for (const s of skills) {
            if (!GUEST_OK.has(s.name)) continue;
            let m; try { m = s.test(ctx); } catch { continue; }
            if (!m) continue;
            const r = await s.run(m, ctx);
            if (r != null) { local(); return this.respond(r, { intent: s.name, source, user: t }); }
          }
          return api.online && api.aiReady ? await this.askAI(ctx) : this.respond('Guest mode is on, and I need the AI for that one.', { intent: 'guest', source, user: t });
        }
        // 1. an answer to a question I just asked
        if (this.pending && Date.now() - this.pending.t < 180000) {
          const p = this.pending;
          this.pending = null;
          local();
          const r = await this.answerPending(p, ctx);
          if (r !== undefined) return this.respond(r, { intent: 'pending:' + p.kind, source, user: t });
        } else this.pending = null;
        // with the AI there, it answers everything but instant commands (it follows the conversation itself too)
        const smart = store.dev.smartAll !== false && (api.online ? api.aiReady : solo.ready()) && source !== 'routine';
        // 2. short follow-ups like "and tomorrow?"
        // (still rewritten after an instant command: "how many calories in a croissant" ... "what about a bagel")
        const fu = smart && !INSTANT.has(this.last?.intent) ? null : this.followUp(ctx);
        if (fu) { local(); return this.handle(fu, { source, quiet: true }); }
        // 3. your routines
        const rt = this.routineFor(ctx.l);
        if (rt) { local(); return this.runRoutine(rt, source); }
        // 4. built-in skills, unless ATLAS has learned that one of them gets this phrase wrong
        const key = normPhrase(t);
        const rerouted = (store.d.reroute || []).some(r => r.norm === key);
        // the PC's AI there: nearly everything goes to it (builtIn); the phone on its own (Claude, no PC tools): the
        // phone still does lists, notes and timers itself; no AI at all: every built-in command
        const words = ctx.l.split(/\s+/).filter(Boolean).length, pcAI = api.online && api.aiReady;
        for (const s of rerouted ? [] : !smart ? skills : skills.filter(x => pcAI ? builtIn(x.name, words) : INSTANT.has(x.name) || (!isHost && DEVICE_ONLY.has(x.name)))) {
          let m;
          try { m = s.test(ctx); } catch (e) { console.error('skill test', s.name, e); continue; }
          if (!m) continue;
          // "add it to the list", "note that": what "it" is lives in the conversation, so the AI handles those
          if (smart && PRONOUN.test(ctx.l) && /add|note|list|shop|todo/.test(s.name)) continue;
          let r;
          local();
          try { r = await s.run(m, ctx); } catch (e) { console.error('skill', s.name, e); r = "Sorry, something went wrong with that."; }
          if (r == null) continue;
          // with the AI there, a quick command that couldn't do it ("I don't have...", "I couldn't find...") was probably
          // the wrong reading of what you said: the AI gets it instead of a confused answer
          if (smart && weakReply(r)) { console.info('quick command gave up, asking the AI:', s.name); break; }
          if (source !== 'routine' && !CHATTY.has(s.name)) this.observe(t, s.name, r);
          return this.respond(r, { intent: s.name, source, user: t });
        }
        // 5. the AI model
        return await this.askAI(ctx);
      } finally { A.setThinking(false); }
    },

    // tell the PC about quick commands handled here, so ATLAS can learn habits and notice mistakes
    observe(text, intent, r) {
      if (!api.online) return;
      const reply = typeof r === 'string' ? r : (r && (r.text || r.say)) || '';
      api.post('/api/growth/observe', { text, intent, reply, device: isHost ? 'computer' : 'phone' }, { timeout: 5000 }).catch(() => { });
    },

    async answerPending(p, ctx) {
      const l = ctx.l;
      if (p.kind === 'confirm') {
        if (YES.test(l)) { if (p.run) return await p.run(); if (p.yes) { await this.handle(p.yes, { source: 'pending', quiet: true }); return { text: '', silent: true, skip: true }; } return 'Okay.'; }
        if (NO.test(l)) return pick(['Okay.', 'Very well.', 'No problem.']);
        return undefined;
      }
      if (p.kind === 'food') {
        if (YES.test(l) || /\b(save|log|add|track|record) (it|that|them)\b/.test(l)) {
          A.logFood(p.items, p.src || 'voice');
          const t = store.totals();
          return { text: `Logged${hon()}. That brings today to ${t.kcal.toLocaleString('en-GB')} of ${store.d.goals.kcal.toLocaleString('en-GB')} calories.`, chips: ['Undo that', 'How many calories today?'] };
        }
        if (NO.test(l)) return 'Okay, not logged.';
        return undefined;
      }
      if (p.kind === 'timer-duration') {
        const s = parseDuration(l); if (!s) return undefined;
        A.timers.add(s, p.label || ''); return `Timer set for ${fmtDur(s)}.`;
      }
      if (p.kind === 'alarm-time') {
        const w = extractWhen(l, new Date(), { preferAm: true }); if (!w) return NO.test(l) ? 'Okay.' : undefined;
        store.add('alarms', { at: +w.date, label: '', repeat: null, on: true });
        return `Alarm set for ${fmtWhen(w.date)}.`;
      }
      if (p.kind === 'reminder-time') {
        const w = extractWhen(l, new Date()); if (!w) return NO.test(l) ? 'Okay.' : undefined;
        store.add('reminders', { text: cap(p.text), at: +w.date, done: false });
        return `I'll remind you to ${p.text} ${w.dur ? 'in ' + fmtDur(w.dur) : fmtWhen(w.date)}.`;
      }
      if (p.kind === 'reminder-text') {
        if (NO.test(l)) return 'Okay.';
        const text = ctx.t.replace(/^(to|about)\s+/i, '');
        if (p.at) { store.add('reminders', { text: cap(text), at: p.at, done: false }); return `I'll remind you to ${text} ${fmtWhen(new Date(p.at))}.`; }
        return { text: `When should I remind you to ${text}?`, pending: { kind: 'reminder-time', text }, expectReply: true };
      }
      if (p.kind === 'note-text') { if (NO.test(l)) return 'Okay.'; store.add('notes', { text: cap(ctx.t) }); return 'Noted.'; }
      if (p.kind === 'kcal-for') {
        const k = /(\d+)/.exec(numberize(l)); if (!k) return NO.test(l) ? 'Okay, not logged.' : undefined;
        A.logFood([{ desc: p.desc, kcal: Number(k[1]), protein: 0 }], 'manual');
        return `Logged ${p.desc} at ${k[1]} calories.`;
      }
      if (p.kind === 'event-time') {
        const e = A.eventFrom ? A.eventFrom(ctx.t) : { w: extractWhen(l, new Date()) };
        if (!e.w) return NO.test(l) ? 'Okay, I won\'t add it.' : undefined;
        return await A.addEvent(p.title || e.title || 'Event', e.w.date, !!e.w.dateOnly);
      }
      if (p.kind === 'checkin') {
        const short = l.split(' ').length <= 6;
        if (/\b(accident|crash|crashed|hurt|injured|bleeding|emergency|help me|ambulance|police|fire|attacked)\b/.test(l)) return A.emergencyReply();
        if (short && /\b(broke(?:n)? down|breakdown|flat tyre|flat tire|puncture|won'?t start|dead battery|ran out of (?:petrol|fuel|gas))\b/.test(l)) return { text: `Sorry to hear that${hon()}. Are you somewhere safe? If you need recovery, I can find breakdown help near you.`, chips: ['Breakdown recovery near me'] };
        if (short && (YES.test(l) || /\b(fine|ok|okay|alright|all right|all good|no problem|traffic|red light|lights|petrol|fuel|coffee|parked|parking|stopped for|waiting|drive ?thru|drive ?through|shop|shopping)\b/.test(l))) return pick([`Glad to hear it${hon()}.`, `Very good${hon()}. Carry on.`, `Understood${hon()}.`]);
        return undefined;
      }
      if (p.kind === 'rps') {
        const opts = ['rock', 'paper', 'scissors'];
        const theirs = opts.find(o => l.includes(o)); if (!theirs) return undefined;
        const mine = pick(opts), win = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
        return { text: `I chose ${mine}. ${theirs === mine ? "It's a draw." : win[theirs] === mine ? 'You win.' : 'I win.'}`, chips: ['Rock paper scissors'] };
      }
      return undefined;
    },

    followUp(ctx) {
      const last = this.last?.intent;
      const m = /^(?:and |but |ok |okay )?(?:what about|how about|and|what of)\s+(.+?)\??$/.exec(ctx.l);
      if (!m || !last) {
        if (/^(another|another one|one more|again|more)$/.test(ctx.l) && (last === 'joke' || last === 'fact')) return last === 'joke' ? 'tell me a joke' : 'tell me a fun fact';
        return null;
      }
      const rest = m[1];
      if (last === 'weather') return 'weather ' + rest;
      if (last === 'time-in') return 'what time is it in ' + rest.replace(/^in /, '');
      if (last === 'kcal-lookup' || last === 'pending:food') return 'how many calories in ' + rest;
      if (last === 'wiki') return 'who is ' + rest;
      if (last === 'currency') return null;
      return null;
    },

    routineFor(l) {
      const t = l.replace(/[^a-z0-9' ]/g, '').trim();
      const run = /^(?:run|start|do) (?:the |my )?(.+?) (?:routine|protocol)$/.exec(t);
      for (const r of store.d.routines || []) {
        const triggers = String(r.trigger || '').toLowerCase().split(',').map(s => s.replace(/[^a-z0-9' ]/g, '').trim()).filter(Boolean);
        if (triggers.includes(t)) return r;
        if (run && triggers.some(x => x === run[1] || x.includes(run[1]))) return r;
      }
      return null;
    },

    async runRoutine(r, source) {
      const intro = String(r.say || '').replace(/\{hon\}/g, hon()).replace(/\{name\}/g, P().name || '');
      if (intro) this.respond({ text: intro }, { intent: 'routine', source });
      for (const step of r.steps || []) { if (String(step).trim()) await this.handle(step, { source: 'routine', quiet: true }); }
      return { intent: 'routine', text: intro };
    },

    respond(reply, meta) {
      if (typeof reply === 'string') reply = { text: reply };
      if (reply.skip) return reply;
      const text = reply.text ?? reply.say ?? '';
      const say = reply.say ?? reply.text ?? '';
      const card = reply.card || A.takeCard?.();
      if (text || card) ui.addAi(text, { card });
      if (!reply.silent && say) voice.speak(say, { flush: meta.source !== 'routine' });
      ui.setChips(reply.chips || DEFAULT_CHIPS);
      if (reply.pending) this.pending = { ...reply.pending, t: Date.now() };
      this.last = { intent: meta.intent, text, say };
      this.remember(meta.user, text);
      A.afterReply?.(reply, meta);
      return { ...reply, intent: meta.intent };
    },

    remember(user, text) {
      if (user) this.history.push({ role: 'user', content: user, t: Date.now() });
      if (text) this.history.push({ role: 'assistant', content: text, t: Date.now() });
      if (this.history.length > 24) this.history.splice(0, this.history.length - 24);
    },

    systemPrompt() {
      const p = P(), now = new Date(), tot = store.totals(), g = store.d.goals;
      const facts = (store.d.memory || []).slice(-25).map(m => '- ' + m.text).join('\n');
      const h = p.hon === 'none' ? '' : p.hon === 'name' ? (p.name || '') : (p.hon || 'sir');
      return [
        `You are ${p.assistant || 'ATLAS'}, a personal AI assistant with the manner of a refined, quick-witted British butler.`,
        `You are talking with ${p.name || 'the user'}${h ? `, whom you address as "${h}" now and then (not in every sentence)` : ''}.`,
        'Your replies are read aloud, so keep them short: one to three sentences unless asked for more. Use plain spoken British English. No markdown, lists, emojis or stage directions.',
        'Be warm, precise and lightly dry-humoured. Other parts of the app handle timers, alarms, reminders, notes, food logging, weather and device control, so never claim you did one of those yourself; if asked, tell the user the exact phrase to say, for example "set a timer for 10 minutes".',
        'You run on the user\'s own computer and cannot browse the internet in this conversation. If asked about live news, prices, scores or anything after your training, say you can\'t check that rather than guessing.',
        `It is ${fmtDateSpoken(now, true)}, ${fmtTime(now)}.${p.city ? ' Home city: ' + p.city + '.' : ''}`,
        facts ? `Facts the user asked you to remember:\n${facts}` : '',
        `Today's food so far: ${tot.kcal} kcal of a ${g.kcal} kcal goal, ${Math.round(tot.protein)} g protein.`,
      ].filter(Boolean).join('\n');
    },

    offlineReason() {
      const ai = api.info?.ai || {};
      if (!api.online) return "I can't reach your computer at the moment";
      if (ai.pull?.status && !['success', 'error', ''].includes(ai.pull.status)) return `I'm still downloading my AI model, ${ai.pull.pct || 0} percent done`;
      if (!ai.installed) return "the AI engine, Ollama, isn't installed on your computer yet";
      if (!ai.running) return "the AI engine on your computer isn't running";
      return "there's no AI model downloaded yet";
    },

    // The PC is off or out of reach: the phone asks Claude itself (see solo.js).
    async askSolo(ctx) {
      const m = ui.addAi('', { typing: true });
      voice.stop();
      m.status?.('Thinking on the phone');
      try {
        const hist = this.history.slice(-10);
        // no signal for Claude: the iPhone's own AI (iOS 26) answers instead
        const text = (await solo.ask(ctx.t, hist).catch(e => (solo.local() ? solo.askLocal(ctx.t, hist) : Promise.reject(e)))).replace(/\*\*|__|^#+\s*/gm, '').trim();
        m.done(); m.set(text);
        if (store.dev.speak) voice.speak(text);
        ui.liveCaption(text, true);
        this.last = { intent: 'ai', text, say: text };
        this.remember(ctx.t, text);
        return { intent: 'ai-solo', text, expectReply: /\?\s*$/.test(text) };
      } catch (e) {
        m.done();
        const text = e.status === 401 ? `The Claude key on this phone stopped working${hon()}. Connect to your PC once and I'll pick up the new one.`
          : /fetch|network|load failed/i.test(String(e.message)) ? `I can't reach the internet from here${hon()}.` : `That didn't work on the phone: ${String(e.message).slice(0, 120)}`;
        m.set(text); voice.speak(text);
        return { intent: 'ai-error', text };
      }
    },

    async askAI(ctx) {
      if (!api.online && solo.ready()) return this.askSolo(ctx);
      if (!api.aiReady) {
        if (api.online && /^(who|what|when|where|why|how|tell me|explain|is|are|does|do|can)\b/.test(ctx.l)) {
          const q = ctx.l.replace(/^(who|what|when|where|why|how)( is| was| are| were| did| does| do)?( the| a| an)?\s+/, '').replace(/^tell me about\s+/, '');
          const w = await api.get('/api/wiki?q=' + encodeURIComponent(q)).catch(() => null);
          if (w && w.extract && w.type !== 'disambiguation') {
            const short = (w.extract.match(/[^.!?]+[.!?]+/g) || [w.extract]).slice(0, 2).join(' ').trim();
            return this.respond({ text: `My AI isn't available, but here's what Wikipedia says: ${short}`, card: { type: 'wiki', title: w.title, extract: w.extract, url: w.url } }, { intent: 'wiki-fallback', source: ctx.source, user: ctx.t });
          }
        }
        return this.respond({ text: `I'm afraid ${this.offlineReason()}${hon()}, so I can't answer that one yet. I can still handle timers, reminders, notes, calories, weather and more. Say "help" for the list.`, chips: ['What can you do?', 'System status'] }, { intent: 'offline', source: ctx.source, user: ctx.t });
      }
      const m = ui.addAi('', { typing: true });
      voice.stop();
      let shown = '', buf = '';
      let spoke = 0;
      const flush = force => {
        for (; ;) {
          let x = /^([\s\S]*?[.!?])(\s+|$)/.exec(buf);
          if (!spoke && !force && (!x || !x[2]) && buf.length > 50) {  // a long first sentence: start at its first pause
            const c = /^([\s\S]{18,}?[,;:\u2014])\s+/.exec(buf);
            if (c) x = [c[0], c[1], ' '];
          }
          if (!x || (x[1].trim().length < (spoke ? 14 : 4) && !force)) break;   // a short first sentence ("Done.") goes straight out
          if (!x[2] && !force) break;
          voice.enqueue(x[1]); spoke++; buf = buf.slice(x[0].length);
        }
        if (force && buf.trim()) { voice.enqueue(buf); buf = ''; }
      };
      const tidy = t => t.replace(/\*\*|__|^#+\s*/gm, '').trim();
      const body = { text: ctx.t, history: this.history.slice(-20), device: isHost ? 'computer' : 'phone', device_id: store.dev.id, rid: ctx.rid, ...(A.here?.() || {}) };
      try {
        const last = await api.agent(body, ev => {
          ctx.onEvent?.(ev);
          if (ev.type === 'delta') {
            shown += ev.text; buf += ev.text;
            m.set(tidy(shown)); ui.liveCaption(tidy(shown));
            if (store.dev.speak) flush(false);
          } else if (ev.type === 'card') m.card(ev.card);
          else if (ev.type === 'action') A.agentAction?.(ev.action);
          else if (ev.type === 'status') { ui.setStatus(ev.text); if (!shown) m.status?.(ev.text); }
        }, { signal: ctx.signal });
        m.done();
        if (store.dev.speak) flush(true);
        const final = tidy((last && last.text) || shown) || '…';
        if (final !== tidy(shown)) { m.set(final); if (!shown && store.dev.speak) voice.speak(final, { flush: false }); }
        ui.liveCaption(final, true);
        ui.setChips(DEFAULT_CHIPS);
        this.last = { intent: 'ai', text: final, say: final };
        this.remember(ctx.t, final);
        return { intent: 'ai', text: final, expectReply: /\?\s*$/.test(final) };
      } catch (e) {
        m.done();
        if (ctx.signal?.aborted) { m.el.remove(); ctx.meEl?.remove(); return { intent: 'aborted' }; }  // you carried on talking
        if (e.code === 404) return this.askAIPlain(ctx, m);
        const msg = String(e.message || e);
        const text = e.friendly ? msg : /offline|fetch|network|timeout/i.test(msg + e.code) ? `I lost the connection to my AI${hon()}. Please try again.` : `My AI hit a problem: ${msg.replace(/^ollama:\s*/, '').slice(0, 160)}`;
        m.set(text);
        voice.speak(text);
        return { intent: 'ai-error', text };
      }
    },

    // For an older ATLAS server without the agent.
    async askAIPlain(ctx, m) {
      const msgs = [{ role: 'system', content: this.systemPrompt() }, ...this.history.slice(-12), { role: 'user', content: ctx.t }];
      let full = '';
      try {
        full = await api.chat(msgs, { onPiece: (piece, all) => m.set(all) });
      } catch (e) { full = "I couldn't reach my AI just now."; }
      m.set(full); m.done(); voice.speak(full);
      this.remember(ctx.t, full);
      return { intent: 'ai', text: full };
    },
  };
  return brain;
}

// Everything ATLAS can do without the AI model. Each skill: { name, test(ctx) -> match|false, run(match, ctx) -> reply }.
// A reply is a string or { text, say, card, pending, chips, silent, expectReply }.
import { pick, cap, fmtTime, fmtDateSpoken, fmtDur, fmtWhen, relDay, parseDuration, extractWhen, removeSpans, findDate, dayKey, addDays, daysBetween, startOfDay, fmtNum, numberize, ordinal, DAYS, uid, distKm } from './util.js';
import { calc, convertUnits, parseCurrency, CURRENCIES } from './calc.js';
import { parseFoods, findFood } from './food.js';
import { parseMoney, logSpend, undoSpend, setBudget, summary as spendSummary, addIou, settle as settleIou, iouSummary, iouWith, categoryNamed } from './money.js';
import { native } from './native.js';
import { store } from './store.js';
import { api, isHost } from './api.js';

const YES = /^(yes|yeah|yep|yup|ya|sure|ok|okay|go ahead|do it|please do|please|affirmative|correct|confirm(ed)?|save it|save|log it|log that|add it|go on|absolutely|definitely|of course|yes please|sounds good|that's right|right|aye)\b/;
const NO = /^(no|nope|nah|cancel|don'?t|do not|never ?mind|forget it|negative|no thanks|not now|leave it|skip( it)?|discard)\b/;
export { YES, NO };

const CUR_NAME = { gbp: 'pounds', eur: 'euros', usd: 'US dollars', jpy: 'yen', cad: 'Canadian dollars', aud: 'Australian dollars', chf: 'Swiss francs', cny: 'yuan', inr: 'rupees', sek: 'Swedish kronor', nok: 'Norwegian kroner', dkk: 'Danish kroner', pln: 'zloty', try: 'Turkish lira', nzd: 'New Zealand dollars', mxn: 'Mexican pesos', brl: 'Brazilian reais', krw: 'won', hkd: 'Hong Kong dollars', sgd: 'Singapore dollars', zar: 'rand', thb: 'baht', czk: 'koruna', huf: 'forint', ils: 'shekels', php: 'Philippine pesos', idr: 'rupiah', myr: 'ringgit', ron: 'lei', isk: 'Icelandic krona' };

const TZ = {
  'london|uk|england|britain|great britain|scotland|wales|edinburgh|manchester|birmingham|glasgow|cardiff|belfast|liverpool|leeds|bristol': 'Europe/London',
  'dublin|ireland': 'Europe/Dublin', 'lisbon|portugal|porto': 'Europe/Lisbon', 'reykjavik|iceland': 'Atlantic/Reykjavik', 'tenerife|canary islands|gran canaria|lanzarote': 'Atlantic/Canary',
  'paris|france|nice|lyon': 'Europe/Paris', 'berlin|germany|munich|frankfurt|hamburg': 'Europe/Berlin', 'madrid|spain|barcelona|ibiza|malaga|majorca|mallorca': 'Europe/Madrid',
  'rome|italy|milan|venice|florence|naples': 'Europe/Rome', 'amsterdam|netherlands|holland': 'Europe/Amsterdam', 'brussels|belgium': 'Europe/Brussels', 'zurich|geneva|switzerland': 'Europe/Zurich',
  'vienna|austria': 'Europe/Vienna', 'stockholm|sweden': 'Europe/Stockholm', 'oslo|norway': 'Europe/Oslo', 'copenhagen|denmark': 'Europe/Copenhagen', 'helsinki|finland': 'Europe/Helsinki',
  'warsaw|poland|krakow': 'Europe/Warsaw', 'prague|czech republic|czechia': 'Europe/Prague', 'budapest|hungary': 'Europe/Budapest', 'athens|greece|crete': 'Europe/Athens', 'istanbul|turkey': 'Europe/Istanbul',
  'malta': 'Europe/Malta', 'cyprus': 'Asia/Nicosia', 'moscow|russia': 'Europe/Moscow', 'kyiv|kiev|ukraine': 'Europe/Kyiv', 'bucharest|romania': 'Europe/Bucharest',
  'dubai|abu dhabi|uae|united arab emirates': 'Asia/Dubai', 'doha|qatar': 'Asia/Qatar', 'riyadh|saudi arabia|jeddah': 'Asia/Riyadh', 'tel aviv|jerusalem|israel': 'Asia/Jerusalem', 'tehran|iran': 'Asia/Tehran',
  'cairo|egypt': 'Africa/Cairo', 'johannesburg|cape town|south africa': 'Africa/Johannesburg', 'lagos|nigeria': 'Africa/Lagos', 'nairobi|kenya': 'Africa/Nairobi', 'marrakech|morocco': 'Africa/Casablanca',
  'mumbai|delhi|new delhi|india|bangalore|bengaluru|chennai|kolkata': 'Asia/Kolkata', 'karachi|lahore|islamabad|pakistan': 'Asia/Karachi', 'dhaka|bangladesh': 'Asia/Dhaka', 'kathmandu|nepal': 'Asia/Kathmandu', 'colombo|sri lanka': 'Asia/Colombo',
  'bangkok|thailand|phuket': 'Asia/Bangkok', 'singapore': 'Asia/Singapore', 'kuala lumpur|malaysia': 'Asia/Kuala_Lumpur', 'jakarta|indonesia': 'Asia/Jakarta', 'bali': 'Asia/Makassar', 'manila|philippines': 'Asia/Manila',
  'hanoi|ho chi minh|saigon|vietnam': 'Asia/Ho_Chi_Minh', 'hong kong': 'Asia/Hong_Kong', 'beijing|shanghai|china|shenzhen': 'Asia/Shanghai', 'taipei|taiwan': 'Asia/Taipei', 'seoul|korea|south korea': 'Asia/Seoul', 'tokyo|japan|osaka|kyoto': 'Asia/Tokyo',
  'sydney|australia|canberra': 'Australia/Sydney', 'melbourne': 'Australia/Melbourne', 'brisbane|queensland': 'Australia/Brisbane', 'perth': 'Australia/Perth', 'adelaide': 'Australia/Adelaide', 'auckland|wellington|new zealand': 'Pacific/Auckland',
  'honolulu|hawaii': 'Pacific/Honolulu', 'anchorage|alaska': 'America/Anchorage', 'los angeles|la|san francisco|seattle|vancouver|california|las vegas|san diego|portland': 'America/Los_Angeles',
  'denver|colorado|salt lake city': 'America/Denver', 'phoenix|arizona': 'America/Phoenix', 'chicago|texas|dallas|houston|austin|mexico city|mexico|new orleans|minneapolis': 'America/Chicago',
  'new york|nyc|boston|miami|washington|washington dc|toronto|montreal|atlanta|philadelphia|florida|orlando|canada|america|usa|united states|the us|the states|ottawa': 'America/New_York',
  'bogota|colombia': 'America/Bogota', 'lima|peru': 'America/Lima', 'santiago|chile': 'America/Santiago', 'buenos aires|argentina': 'America/Argentina/Buenos_Aires', 'sao paulo|rio|rio de janeiro|brazil': 'America/Sao_Paulo',
};
const TZ_INDEX = Object.entries(TZ).flatMap(([k, v]) => k.split('|').map(n => [n, v])).sort((a, b) => b[0].length - a[0].length);

const JOKES = [
  'I tried to catch some fog earlier. I mist.', "Why don't skeletons fight each other? They don't have the guts.",
  "I asked the librarian for a book about paranoia. She whispered: it's right behind you.", "I'm reading a book on anti-gravity. I can't put it down.",
  'Why did the scarecrow win an award? He was outstanding in his field.', 'I told my computer I needed a break. It froze in sympathy.',
  "Parallel lines have so much in common. It's a shame they'll never meet.", 'What do you call a fake noodle? An impasta.',
  'I used to be a banker, but I lost interest.', "Why don't eggs tell jokes? They'd crack each other up.", 'The rotation of the Earth really makes my day.',
  "I'd tell you a joke about UDP, but you might not get it.", 'Why was the maths book sad? It had too many problems.', "I'm on a seafood diet. I see food, and I log it.",
  'My wifi went down for five minutes, so I talked to my family. They seem like nice people.', 'What did the ocean say to the beach? Nothing, it just waved.',
  "I've been asked to stop running diagnostics on myself. Apparently it's unsettling.", 'I asked my toaster for advice. It said: take it one slice at a time.',
  'Why do programmers prefer dark mode? Because light attracts bugs.', "I'd make a joke about time travel, but you didn't like it.",
  "What's orange and sounds like a parrot? A carrot.", 'Did you hear about the claustrophobic astronaut? He just needed a little space.',
  "I don't trust stairs. They're always up to something.", 'Why did the bicycle fall over? It was two tired.',
];
const FACTS = [
  'Octopuses have three hearts and blue blood.', 'Honey found in ancient Egyptian tombs was still edible thousands of years later.',
  'A day on Venus is longer than its year.', "Botanically speaking, bananas are berries but strawberries aren't.",
  'The Eiffel Tower grows around 15 centimetres taller in summer as the iron expands in the heat.', 'Wombat droppings are cube-shaped.',
  'There are more possible games of chess than atoms in the observable universe.', 'Sharks were around before trees existed.',
  'A group of flamingos is called a flamboyance.', 'The war between Britain and Zanzibar in 1896 lasted less than 45 minutes.',
  "Sea otters hold hands while they sleep so they don't drift apart.", 'Light from the Sun takes about 8 minutes and 20 seconds to reach Earth.',
  'Oxford University is older than the Aztec Empire.', 'Cleopatra lived closer in time to the Moon landing than to the building of the Great Pyramid.',
  "Scotland's national animal is the unicorn.", 'A bolt of lightning is about five times hotter than the surface of the Sun.',
  "Koalas have fingerprints that are almost impossible to tell apart from a human's.", "The word robot comes from a Czech word for forced labour.",
  'Venus is the hottest planet in the solar system, even though Mercury is closer to the Sun.', 'A typical fluffy cumulus cloud weighs around 500 tonnes.',
  'The inventor of the Pringles tube had some of his ashes buried in one.', "Your stomach makes a new layer of lining every few days so it doesn't digest itself.",
];
const EIGHT = ['All indicators say yes.', "I'd put money on it.", 'Unclear. Ask me again after a cup of tea.', 'Not a chance.', 'Probably.',
  'The data says no.', 'Absolutely.', 'Ask me again when I am less busy.', 'My sensors say yes.', "I wouldn't count on it.", 'Without a doubt.', 'Doubtful.'];

const SITES = {
  youtube: 'https://www.youtube.com', netflix: 'https://www.netflix.com', gmail: 'https://mail.google.com', google: 'https://www.google.com',
  'google maps': 'https://maps.google.com', maps: 'https://maps.google.com', amazon: 'https://www.amazon.co.uk', 'bbc news': 'https://www.bbc.co.uk/news', bbc: 'https://www.bbc.co.uk',
  'bbc sport': 'https://www.bbc.co.uk/sport', iplayer: 'https://www.bbc.co.uk/iplayer', 'bbc iplayer': 'https://www.bbc.co.uk/iplayer', reddit: 'https://www.reddit.com',
  twitter: 'https://x.com', x: 'https://x.com', instagram: 'https://www.instagram.com', tiktok: 'https://www.tiktok.com', facebook: 'https://www.facebook.com',
  linkedin: 'https://www.linkedin.com', 'spotify web': 'https://open.spotify.com', 'whatsapp web': 'https://web.whatsapp.com', github: 'https://github.com',
  wikipedia: 'https://en.wikipedia.org', outlook: 'https://outlook.live.com', 'google drive': 'https://drive.google.com', drive: 'https://drive.google.com',
  'google calendar': 'https://calendar.google.com', twitch: 'https://www.twitch.tv', 'disney plus': 'https://www.disneyplus.com', 'disney+': 'https://www.disneyplus.com',
  'prime video': 'https://www.primevideo.com', ebay: 'https://www.ebay.co.uk', 'youtube music': 'https://music.youtube.com', pinterest: 'https://www.pinterest.com',
  'google photos': 'https://photos.google.com', 'google docs': 'https://docs.google.com', chatgpt: 'https://chatgpt.com', claude: 'https://claude.ai', discord: 'https://discord.com/app',
  'the guardian': 'https://www.theguardian.com', guardian: 'https://www.theguardian.com', 'sky news': 'https://news.sky.com', 'sky sports': 'https://www.skysports.com',
  'met office': 'https://www.metoffice.gov.uk', 'national rail': 'https://www.nationalrail.co.uk', tfl: 'https://tfl.gov.uk', 'google translate': 'https://translate.google.com', translate: 'https://translate.google.com',
};
const PHONE_APPS = { spotify: 'spotify://', whatsapp: 'whatsapp://', instagram: 'instagram://', 'apple music': 'music://', music: 'music://', facetime: 'facetime://', maps: 'maps://', 'apple maps': 'maps://', youtube: 'youtube://', netflix: 'nflx://', settings: 'app-settings:', tiktok: 'snssdk1233://', snapchat: 'snapchat://', uber: 'uber://', discord: 'discord://', twitter: 'twitter://', x: 'twitter://' };
const PC_APP_WORDS = /\b(spotify|steam|discord|calculator|notepad|paint|file explorer|explorer|files|finder|settings|system settings|task manager|activity monitor|command prompt|terminal|powershell|chrome|google chrome|edge|microsoft edge|firefox|safari|word|excel|powerpoint|outlook|teams|vs code|visual studio code|camera|photos|store|microsoft store|app store|clock|mail|calendar|xbox|whatsapp|netflix|snipping tool|control panel|notes|music|apple music|messages|facetime|slack|zoom|textedit|preview|reminders|text editor)\b/;

const STOP = new Set('a an the my your is are was were be to of in on at for and or i me it that this what where when who which how do does did have has had please can you tell about with from as by'.split(' '));
const words = s => s.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));

export function buildSkills(A) {
  const P = () => store.d.profile;
  const name = () => P().name || '';
  const hon = (chance = 1) => {
    if (Math.random() > chance) return '';
    const h = P().hon;
    if (h === 'none') return '';
    if (h === 'name') return name() ? ', ' + name() : '';
    return ', ' + (h || 'sir');
  };
  const H = s => s.replace(/\{hon\}/g, () => hon()).replace(/\{name\}/g, name());
  const now = () => new Date();
  const clock = d => fmtTime(d, P().clock24);
  const partOfDay = (d = now()) => { const h = d.getHours(); return h < 5 ? 'evening' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; };
  const kgText = kg => P().units === 'us' ? `${fmtNum(kg * 2.20462, 1)} pounds` : P().units === 'uk' ? `${Math.floor(kg / 6.35029)} stone ${Math.round((kg / 6.35029 % 1) * 14)}` : `${fmtNum(kg, 1)} kilos`;
  const listJoin = arr => arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' and ' + arr.at(-1);
  const totalsLine = () => { const t = store.totals(), g = store.d.goals, f = n => n.toLocaleString('en-GB'); return t.kcal > g.kcal ? `${f(t.kcal)} calories, ${f(t.kcal - g.kcal)} over your ${f(g.kcal)} goal` : `${f(t.kcal)} of your ${f(g.kcal)} calories`; };
  const money = n => n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const numL = ctx => numberize(ctx.l, { loneOne: true });

  const S = [];
  const skill = (name, test, run) => S.push({ name, test: typeof test === 'function' ? test : ctx => test.exec(ctx.l), run });

  // ---------------------------------------------------------------- control
  skill('stop', /^(stop|stop it|shut up|be quiet|quiet|silence|enough|stop talking|cancel|never ?mind|forget it|that'?s enough|hush|ok stop|okay stop)$/, () => {
    A.stopAll();
    return { text: 'Okay.', silent: true };
  });
  skill('repeat', /^(repeat( that| yourself)?|say (that|it) again|what did you (just )?say|pardon|come again|sorry what|what was that)\??$/, (m, ctx) =>
    ctx.last?.say ? { text: ctx.last.text, say: ctx.last.say } : "I haven't said anything yet.");

  skill('leaving', /^(?:i'?ll be (?:right )?back|be right back|brb|back (?:soon|in a bit|shortly)|i'?m (?:heading|going) out|gotta go|got to go|i'?m off out)$/, () =>
    ({ text: H(pick(['Very good{hon}. See you soon.', 'Safe travels{hon}.', "I'll hold the fort{hon}.", "Of course{hon}. I'll be here."])), chips: isHost ? ['Ring my phone'] : ['Start drive mode'] }));

  skill('sleep', /^(go to sleep|sleep|sleep mode|goodbye|good bye|bye|bye bye|see you( later)?|that'?s all|that will be all|that'?ll be all|dismissed|stand down|power down|deactivate|go away|thanks,? that'?s all)$/, () => {
    A.sleep();
    return H(pick(['Very good{hon}.', "As you wish{hon}. I'll be here.", 'Standing by{hon}.', 'Of course{hon}. Call if you need me.']));
  });
  skill('wake', /^(wake up|wakey wakey|rise and shine|are you (there|awake|up|online|on)|you there|you awake|hello\?|anyone there|time to work|daddy'?s home|mummy'?s home|i'?m back)$/, () => A.wakeGreeting());
  skill('handsfree', /\b(turn on|enable|start|activate|switch on|turn off|disable|stop|deactivate|switch off)\s+(the\s+)?(hands[- ]?free|always[- ]?listening|wake word|listening mode|wake phrase)/, m => {
    const on = !/off|disable|stop|deactivate/.test(m[1]);
    const ok = A.setHandsFree(on);
    if (on && !ok) return "I can't listen continuously in this browser. Tap the microphone instead.";
    return on ? H(isHost ? 'Wake word armed{hon}.' : 'Hands-free is on{hon}.') : (isHost ? 'Wake word off. Ctrl+Alt+Space still works.' : 'Hands-free is off.');
  });

  // ---------------------------------------------------------------- social
  skill('greet', /^(hi|hello|hey|hiya|heya|yo|howdy|greetings|good (morning|afternoon|evening|day)|morning|evening|afternoon|sup|what'?s up|wassup)( there)?( (atlas|mate|buddy|pal|friend))?[!.]*$/, m => {
    const pod = partOfDay();
    if (/good morning|^morning/.test(m[0]) && pod === 'morning') {
      return { text: H(`Good morning{hon}. It's ${clock(now())}. Would you like your briefing?`), pending: { kind: 'confirm', yes: 'brief me' }, chips: ['Yes', 'No thanks'], expectReply: true };
    }
    const g = pod === 'morning' ? 'Good morning' : pod === 'afternoon' ? 'Good afternoon' : 'Good evening';
    return H(pick([`${g}{hon}. How can I help?`, `${g}{hon}. What can I do for you?`, `Hello{hon}. What do you need?`]));
  });
  skill('howareyou', /^(how are (you|things)( doing| today)?|how'?s it going|how are you doing|you (ok|okay|alright|good)|are you (ok|okay|alright)|alright\??|you alright|how do you feel|how'?s your day)/, () =>
    H(pick(['All systems are running smoothly{hon}. Thank you for asking.', 'Fully charged and slightly overqualified{hon}. How are you?', 'Never better{hon}. What can I do for you?', 'Operating at peak efficiency{hon}. And yourself?'])));
  skill('fine', /^(i'?m (good|fine|great|ok|okay|alright|not bad|well)|good thanks|fine thanks|not bad|all good)\b/, () => H(pick(['Glad to hear it{hon}.', 'Excellent{hon}. What shall we do?', 'Splendid{hon}.'])));
  skill('thanks', /^(thank(s| you)( very much| so much)?|cheers|ta|nice one|good (job|work)|well done|brilliant|perfect|great|awesome|nice|cool|lovely|legend|you'?re (the best|amazing|great))( atlas)?[!.]*$/, () =>
    H(pick(["You're welcome{hon}.", 'Always a pleasure{hon}.', 'Happy to help{hon}.', 'Any time{hon}.', 'At your service{hon}.'])));
  skill('love', /^(i love you|love you|i like you|you'?re cute|marry me)/, () => H(pick(["I'm flattered{hon}. Shall we keep things professional?", 'That is very kind{hon}. I am rather fond of you too.'])));
  skill('identity', /\b(who|what) are you\b|what'?s your name|what is your name|introduce yourself|who (made|built|created|programmed) you|are you (an? )?(ai|robot|human|real)|where do you live|what are you made of/, m => {
    if (/made|built|created|programmed/.test(m[0])) return H("I was built for you{hon}, and I run on your own computer, so your data stays with you.");
    if (/human|real/.test(m[0])) return H("I'm an AI assistant{hon}. Real enough to set your timers, not real enough to eat the biscuits.");
    if (/where do you live/.test(m[0])) return H('I live on your computer{hon}, and visit your phone when you call.');
    return H(`I'm ${P().assistant || 'ATLAS'}, your personal assistant{hon}. I can talk, track your food from a photo, manage timers and reminders, and control your computer. Say "help" to see more.`);
  });
  skill('help', /^(help( me)?|what can you do|what (else )?can you do|what are your (features|abilities|commands|skills)|commands|show (me )?(the )?commands|how do (i|you) use (you|this)|what can i (say|ask)|abilities|features|list commands|capabilities)\??$/, () =>
    ({ text: 'Here are some things you can ask me. You can also just talk normally.', say: 'Here are some of the things I can do. You can also just ask in your own words.', card: { type: 'help' } }));
  skill('joke', /\b(tell|know|got|have) (me |us )?(a |another |any )?(good |funny )?jokes?\b|make me laugh|something funny|^jokes?$|^another( one)?$/, (m, ctx) => {
    if (/^another/.test(ctx.l) && ctx.last?.intent !== 'joke') return null;
    let j; do { j = pick(JOKES); } while (j === A.lastJoke && JOKES.length > 1);
    A.lastJoke = j;
    return { text: j, chips: ['Another one', 'Tell me a fun fact'] };
  });
  skill('fact', /\b(fun|random|interesting|cool) fact\b|tell me (a fact|something (interesting|cool|i don'?t know))|teach me something|^facts?$/, () => ({ text: pick(FACTS), chips: ['Another fact', 'Tell me a joke'] }));
  skill('another-fact', /^another fact$/, () => pick(FACTS));
  skill('compliment', /^(compliment me|say something nice|cheer me up|make me feel (good|better))/, () =>
    H(pick(['You have excellent taste in assistants{hon}.', 'Your questions are consistently the highlight of my day{hon}.', 'I have run the numbers{hon}. You are doing better than you think.'])));
  skill('roast', /^(roast me|insult me|be mean)/, () => H(pick(["I'm far too polite for that{hon}. Although your browser history does raise questions.", 'I would, but my programming insists I remain a gentleman{hon}.'])));
  skill('coin', /\b(flip|toss) (a |the )?coin\b|heads or tails/, () => { const r = Math.random() < 0.5 ? 'Heads' : 'Tails'; return { text: `${r}.`, chips: ['Flip again'] }; });
  skill('flip-again', /^flip again$/, () => (Math.random() < 0.5 ? 'Heads.' : 'Tails.'));
  skill('dice', /\broll (an? |the |(\d+) )?(dice|die|d(\d+))\b|^roll\b/, (m, ctx) => {
    const l = numL(ctx);
    const n = Math.min(10, Number((/roll (\d+)/.exec(l) || [])[1] || 1));
    const sides = Number((/d(\d+)/.exec(l) || [])[1] || (/(\d+)[- ]sided/.exec(l) || [])[1] || 6);
    const rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * sides));
    return n === 1 ? `You rolled a ${rolls[0]}.` : `You rolled ${listJoin(rolls.map(String))}. That's ${rolls.reduce((a, b) => a + b, 0)} in total.`;
  });
  skill('random-number', /(pick|choose|give me|generate|think of) a (random )?number(?: between (\-?\d+) and (\-?\d+)| from (\-?\d+) to (\-?\d+))?/, (m, ctx) => {
    const mm = /(?:between|from) (-?\d+) (?:and|to) (-?\d+)/.exec(numL(ctx));
    let a = 1, b = 100; if (mm) { a = Math.min(+mm[1], +mm[2]); b = Math.max(+mm[1], +mm[2]); }
    return `${a + Math.floor(Math.random() * (b - a + 1))}.`;
  });
  skill('choose', /^(?:choose|pick|decide)(?: between)? (.+?) or (.+?)\??$|^should i (.+?) or (.+?)\??$/, m => {
    const a = m[1] || m[3], b = m[2] || m[4];
    return H(pick([`I'd go with ${pick([a, b])}{hon}.`, `${cap(pick([a, b]))}, without question.`, `My circuits say ${pick([a, b])}.`]));
  });
  skill('8ball', /magic (8|eight) ball|^will i .+\?$/, () => pick(EIGHT));
  skill('rps', /rock,? paper,? scissors?/, (m, ctx) => {
    const opts = ['rock', 'paper', 'scissors'];
    const mine = pick(opts);
    const theirs = opts.find(o => new RegExp(`\\b${o}\\b`).test(ctx.l.replace(/rock,? paper,? scissors?/, '')));
    if (!theirs) return { text: `Ready. Say rock, paper or scissors.`, pending: { kind: 'rps' }, expectReply: true };
    return rpsResult(theirs, mine);
  });
  function rpsResult(theirs, mine) {
    const win = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    const res = theirs === mine ? "It's a draw." : win[theirs] === mine ? 'You win.' : 'I win.';
    return { text: `I chose ${mine}. ${res}`, chips: ['Rock paper scissors'] };
  }
  skill('bored', /^i'?m (so |really )?bored/, () => H(pick(['How about a quick quiz? Ask me for a fun fact{hon}.', 'Shall I tell you a joke{hon}? Or we could try a breathing exercise. Or I could pick a random film genre for tonight.', 'Might I suggest a walk{hon}? I can check the weather first.'])));
  skill('stressed', /^i'?m (feeling )?(so |really |a bit |very )?(stressed|anxious|overwhelmed|panicking|nervous|tense|wound up)/, () =>
    ({ text: H('Sorry to hear that{hon}. Would you like to do a short breathing exercise with me? It takes about a minute.'), pending: { kind: 'confirm', yes: 'breathing exercise' }, chips: ['Yes', 'No thanks'], expectReply: true }));
  skill('breathe', /\b(breathing|breathe|breath) (exercise|session|practice)|help me (relax|calm down|breathe)|^(let'?s )?breathe$|box breathing|calm me down/, () => { A.breathe(); return { text: H("Let's breathe together{hon}. Follow the circle."), say: 'Follow the circle. Breathe in as it grows.' }; });

  // ---------------------------------------------------------------- settings by voice
  skill('callme', /^(?:call me|my name is|my name'?s|i'?m called|address me as|you can call me) ([a-z' .-]{1,30})$/, (m, ctx) => {
    const raw = /(?:call me|my name is|my name'?s|i'?m called|address me as|you can call me) (.+)$/i.exec(ctx.t)[1].replace(/[.!]+$/, '').trim();
    const titles = { sir: 'sir', madam: "ma'am", "ma'am": "ma'am", maam: "ma'am", mam: "ma'am", boss: 'boss', captain: 'captain', chief: 'chief', commander: 'commander', 'my lord': 'my lord', 'my lady': 'my lady', 'your majesty': 'your majesty', master: 'master', doctor: 'doctor', professor: 'professor' };
    const key = raw.toLowerCase();
    if (titles[key]) { store.update('profile', p => { p.hon = titles[key]; }); return `Very good, ${titles[key]}.`; }
    const nm = raw.split(/\s+/).map(cap).join(' ');
    store.update('profile', p => { p.name = nm; p.hon = p.hon === 'none' ? 'none' : 'name'; });
    return `Very well, ${nm}. I'll remember that.`;
  });
  skill('myname', /^(what'?s|what is|do you know|say) my name\??$/, () => name() ? `You're ${name()}.` : 'You haven\'t told me yet. Say "call me" followed by your name.');
  skill('speed', /\b(speak|talk|go) (a (bit|little) )?(faster|quicker|slower|more slowly|slowly)\b|(faster|slower) please/, (m, ctx) => {
    const faster = /faster|quicker/.test(ctx.l);
    const r = Math.max(0.6, Math.min(1.6, Math.round(((store.dev.rate || 1) + (faster ? 0.1 : -0.1)) * 10) / 10));
    store.setDev('rate', r);
    return faster ? 'Is this better? Speaking a little faster now.' : 'Of course. Speaking a little more slowly now.';
  });
  skill('mute', /^(mute|mute yourself|be silent|stop speaking|don'?t speak|text only|silent mode|go quiet|voice off|turn (your|the) voice off)$/, () => { store.setDev('speak', false); return { text: "I'll stay quiet and reply on screen. Say \"voice on\" to hear me again.", silent: true }; });
  skill('unmute', /^(unmute|unmute yourself|speak (to me|again|up)|voice on|talk to me|turn (your|the) voice (back )?on|start speaking)$/, () => { store.setDev('speak', true); return H('Voice restored{hon}.'); });
  skill('voice-change', /\b(change|switch|different|new) (your |the )?voice\b|voice settings/, () => { A.openSettings('voice'); return 'Here are the voices you can choose from.'; });
  skill('theme', /\b(?:change|switch|set|make)(?: the| your)? (?:theme|colou?rs?|interface|hud)(?: to| colour to)? (\w+)$|^(\w+) (?:theme|mode)$|^go (\w+)$/, m => {
    const word = (m[1] || m[2] || m[3] || '').toLowerCase();
    const map = { blue: 'starlight', starlight: 'starlight', default: 'starlight', normal: 'starlight', night: 'starlight', cyan: 'holo', holo: 'holo', ion: 'holo', gold: 'solar', amber: 'solar', orange: 'solar', yellow: 'solar', solar: 'solar', purple: 'nebula', violet: 'nebula', pink: 'nebula', nebula: 'nebula', green: 'verdant', emerald: 'verdant', verdant: 'verdant', red: 'red', crimson: 'red', white: 'glacier', silver: 'glacier', ice: 'glacier', glacier: 'glacier', mono: 'mono', grey: 'mono', gray: 'mono' };
    if (word === 'classic' || word === 'old') { store.setDev('look', 'film'); A.setTheme(store.dev.theme === 'red' || store.dev.theme === 'starlight' ? 'holo' : store.dev.theme); return H('The classic look it is{hon}.'); }
    if (word === 'new' || word === 'sky') { store.setDev('look', 'meridian'); A.setTheme(store.dev.theme); return H('The night sky it is{hon}.'); }
    if (!map[word]) return null;
    A.setTheme(map[word]);
    return H(`${cap(word)} it is{hon}.`);
  });
  // reminders for a place, set on the iPhone (4.6): "remind me to buy milk when I get home / when I'm near Tesco"
  skill('geo-remind', /^remind me (?:to |about )?(.+?) when (?:i(?:'m| am| get| arrive)?|we(?:'re| get)?) (?:back )?(?:(home|back home)|(?:near|at|to|by) (?:the |a |an )?(.+))$/, m => {
    const place = m[2] ? 'home' : m[3].replace(/[.?!]+$/, '');
    const text = cap(m[1].replace(/\bmy\b/g, 'your'));
    store.update('geo', g => (g || []).filter(x => Date.now() - x.t < 14 * 86400e3).concat([{ id: uid(), place, text, t: Date.now() }]));
    const where = place === 'home' ? 'you get home' : `you're near ${place}`;
    return H(`I'll remind you when ${where}{hon}${native.ok ? '' : '. Your iPhone will pop it up (open the ATLAS app on it once so it picks this up)'}.`);
  });
  skill('set-home', /^(?:set|save|remember|mark) (?:this as |here as )?(?:my )?home(?: here| location| now)?$|^this is (?:my )?home$/, async () => {
    if (!native.ok) return "Say that on your iPhone while you're at home, so I can save where home is.";
    const r = await native.call('setHome', {}, 20000);
    return r?.ok ? H("Saved this as home{hon}. When you get home I'll offer to turn on your PC, and when you leave I'll lock it and turn the lights off. Allow location Always when it asks.") : "I couldn't get your location. Allow ATLAS to use your location in the iPhone's Settings, then try again.";
  });
  // guest mode (4.8): friends can use ATLAS on the PC without your private things
  skill('guest-on', /^(?:(?:turn|switch|put) on |start |go into |enable )?guest mode(?: on)?$|^(?:turn|switch|put) guest mode on$|^i(?:'ve| have) got (?:guests|people|friends) (?:over|round|here)$/, () => { A.setGuest(true); return 'Guest mode is on. Anyone here can ask me things, and your private things are off until you end it.'; });
  skill('only-me', /^(?:from now on )?(?:only|just) (?:listen|reply|respond|answer|talk) ?(?:to )?me\b.*$|^(?:ignore|don'?t (?:listen|reply|respond|talk) to|don'?t answer|stop (?:listening|replying|responding|talking) to|stop answering) (?:everyone|everybody|anyone|anybody|all my friends|my friends|the others|other people)\b.*$/, async () => {
    const r = await A.runTool('discord', { action: 'only_me' }).catch(() => null);
    if (!r || r.error) return r?.error || 'That needs your PC.';
    return r.knows_their_voice ? H("Only you from now on{hon}, in calls and in Discord chat. Say \"listen to everyone\" to undo it.") : H("Only you from now on{hon}. I'm still learning your voice, though: give me a few more commands on the PC outside a call.");
  });
  skill('all-ears', /^(?:listen to|answer|reply to|talk to) (?:everyone|everybody|my friends)(?: again| too| as well)?$|^stop ignoring (?:everyone|everybody|my friends)$/, async () => {
    const r = await A.runTool('discord', { action: 'everyone' }).catch(() => null);
    return !r || r.error ? r?.error || 'That needs your PC.' : H('Your friends can ask me things again{hon}.');
  });
  skill('guest-off', /^(?:(?:turn|switch) off |end |stop |leave |exit |disable )guest mode$|^guest mode off$|^turn guest mode off$/, () => { if (isHost && store.d.guestmode?.on) return "Press End on the screen, or say it on your phone."; A.setGuest(false); return H('Guest mode is off{hon}.'); });
  // a receipt into the money log (4.6)
  skill('scan-receipt', /^(?:scan|log|add|snap|read)(?: a| this| my| the)? receipt$/, () => A.vision('receipt'));
  // a hands-free voice call with ATLAS on this device (4.6)
  skill('call-atlas', /^(?:let'?s talk|call mode|start a call|voice call|let'?s have a (?:chat|call)|stay on the line)$/, () => { if (isHost && !matchMedia('(max-width: 1099px)').matches) return null;   // (on the PC: the AI's conversation mode)
     setTimeout(() => A.startCall?.(), 50); return { text: '', silent: true, skip: true }; });
  // ATLAS phones you (sipcall.py): "call me", "call me in 10 minutes about the oven"
  skill('callme-phone', /^(?:call|ring|phone) me(?: back)?(?: (?:in|after) (\d+|a|an|one|two|three|five|ten|fifteen|twenty|thirty|forty five|sixty) (seconds?|secs?|minutes?|mins?|hours?|hrs?))?(?:,? (about|to say|and say|and tell me|to tell me|to remind me(?: to| about)?|re:?) (.+))?$/, async m => {
    const W = { a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, sixty: 60 };
    const n = m[1] ? (W[m[1]] ?? Number(m[1])) : 0;
    const unit = (m[2] || '').startsWith('h') ? 3600 : (m[2] || '').startsWith('s') ? 1 : 60;
    const delay = n * unit;
    const message = m[4] ? (/remind/.test(m[3]) ? 'Reminder: ' : '') + m[4] : (delay ? 'You asked me to call you.' : 'You asked me to call.');
    // with the PC off (or no Linphone set up), this iPhone rings by itself
    if ((!api.online || !api.info?.phone?.configured) && A.ringMe) {
      if (!delay) return H("I'm right here{hon}. Say \"call me in 10 minutes\" and I'll ring this iPhone.");
      if (A.ringMe(delay, message)) return H(`I'll ring this iPhone in ${n} ${(m[2] || 'minutes').replace(/s?$/, n === 1 ? '' : 's')}{hon}.`);
    }
    const r = await api.post('/api/phone/call', { message, delay }).catch(e => ({ error: e.message }));
    if (r?.error) return r.error;
    return H(delay ? `I'll call you in ${n} ${(m[2] || 'minutes').replace(/s?$/, n === 1 ? '' : 's')}{hon}.` : 'Calling you now{hon}.');
  });
  // how long ATLAS waits for you to finish talking (a setting on the PC: the listening tool)
  skill('listening', /^(?:(?:give me|let me have|i need) (?:a bit |a little |some )?(?:more|longer) time(?: to (?:talk|speak|finish|think))?|let me finish(?: talking| speaking)?|(?:listen|wait) (?:to me )?(?:a bit |a little )?longer(?: (?:before you (?:answer|reply|respond)|when i(?:'m| am) (?:talking|speaking)))?|(?:stop|don'?t keep|quit) (?:cutting me off|interrupting me)|you(?:'re| are| keep)? (?:cutting|cut) me off|answer (?:me )?(?:quicker|faster|sooner)|(?:wait|listen) (?:a bit |a little )?less(?: long)?)$/, async m => {
    if (!api.online) return 'I need the PC for that.';
    const wait = /quicker|faster|sooner|less/.test(m[0]) ? 'shorter' : 'longer';
    const r = await A.runTool('listening', { wait }).catch(e => ({ error: e.message }));
    if (r?.error) return r.error;
    if (r?.at_limit) return H(`That's already as ${wait === 'longer' ? 'patient' : 'quick'} as I go{hon}. It's under Listening in Settings.`);
    return H(wait === 'longer' ? "Of course{hon}. I'll give you more time to finish, and longer still when you trail off mid-sentence." : "Understood{hon}. I'll answer sooner when you pause.");
  });
  // real upgrades to ATLAS's own code (Claude Code on the PC, see engineer.py)
  // "listen to me for longer" asked as an upgrade: the server changes the setting instead
  const patienceReply = r => r.at_limit ? H("That's already as patient as I go{hon}. It's under Listening in Settings.")
    : H("That's a setting rather than an upgrade{hon}, so it's done: I'll give you more time to finish talking.");
  const featureTool = async (action, request = '') => {
    if (!api.online) return 'I need the PC for that.';
    const r = await A.runTool('upgrade', { action, request }).catch(e => ({ error: e.message }));
    A.lastUpgrade = Date.now();
    if (r?.wait) return patienceReply(r);
    if (r?.started) return H(pick(["Upgrading myself now{hon}. I'll tell you when it's installed.", "On it{hon}. This takes a few minutes; I'll say when it's ready."]));
    return r?.note?.replace(/^Say /, '') || r?.error || 'Done.';
  };
  skill('upgrade-feature', /^(?:upgrade|update|improve|reprogram) yourself[:,]? (?:to |so (?:that )?(?:you )?)?(.+)$|^add (?:a |the |an )?(?:new )?(?:feature|ability|function|capability)(?: so| that| where| to| for| which)? (.+)$/, m => featureTool('feature', m[1] || m[2]));
  skill('upgrade-rollback', /^(?:undo|roll ?back|revert|reverse) (?:the |your |that )?(?:last )?upgrade$/, () => featureTool('undo_feature'));
  // ATLAS changing itself: the interface and new panels (mods.py writes them with the local AI)
  const UI_WORDS = /\b(panels?|widgets?|interface|ui|layout|clock|fonts?|text size|colou?rs?|theme|background|ticker|tracker|countdown panel|sidebar|side bar|top bar|rings?|the core|design|look|hud|dashboard|home screen)\b/;
  const NOT_UI = /\b(lights?|lamps?|bulbs?|strip|leds?|hue|bedroom|kitchen|living room|tv|volume|brightness|my screen|monitor|timer|alarm|reminder|note|list|calendar)\b/;
  const upgradeTool = async (action, request = '') => {
    if (!api.online) return "I need the PC to change myself.";
    const r = await A.runTool('upgrade', { action, request }).catch(e => ({ error: e.message }));
    A.lastUpgrade = Date.now();
    if (r?.started && r.code) return H("That's a change to how I work, so Claude Code is doing it{hon}. It takes a few minutes; I'll tell you when it's installed.");
    if (r?.started) return H(pick(["On it{hon}. I'll tell you when it's ready.", 'Working on it{hon}. Give me a minute.', "Right away{hon}. I'll let you know when it's done."]));
    if (r?.wait) return patienceReply(r);
    if (r?.changes) return Array.isArray(r.changes) ? (r.changes.length ? `${r.changes.length} change${r.changes.length > 1 ? 's' : ''}: ${r.changes.map(c => c.title + (c.on ? '' : ' (off)')).join(', ')}.` : 'No changes yet.') : 'No changes yet.';
    return r?.say || r?.error || 'Done.';
  };
  // a bare "undo" means the last upgrade only if one just happened; otherwise it's for whatever was logged last
  skill('upgrade-undo', ctx => /^(?:undo|revert|reverse)(?: (?:the|your|that) (?:last )?(?:change|upgrade))$|^revert(?: that| it)?$|^put it back(?: how it was)?$/.test(ctx.l)
    || (/^undo(?: that| it)?$/.test(ctx.l) && Date.now() - (A.lastUpgrade || 0) < 10 * 60e3) ? [ctx.l] : null, () => upgradeTool('undo'));
  skill('upgrade-reset', /^(?:reset|restore)(?: the| your)? (?:interface|layout|look|design|hud|ui)(?: to (?:default|normal|standard))?$/, () => upgradeTool('reset'));
  skill('upgrade-fix', /^(?:fix|repair) (?:it|that|the (.+?)(?: panel| widget)?)$/, m => upgradeTool('fix', m[1] || ''));
  skill('upgrade-list', /^(?:what|which) (?:changes|mods|upgrades) (?:have you made|did you make|are (?:there|on))\??$|^list (?:your )?(?:changes|mods|upgrades)$/, () => upgradeTool('list'));
  skill('upgrade', ctx => !NOT_UI.test(ctx.l) && /^(?:can you |could you |please )?(?:add|make|change|turn|put|move|hide|show|give|increase|decrease|set|redesign|restyle|rearrange|remove|get rid of|swap|replace|use|i want)\b/.test(ctx.l) && UI_WORDS.test(ctx.l) ? [ctx.t] : null,
    m => upgradeTool('change', m[0]));
  skill('settings', /^(open |show )?(the )?(settings|preferences|options|setup|configuration)$/, () => { A.openSettings(); return { text: 'Opening settings.', silent: true }; });
  skill('connect', /^(?:how do i |can you |help me )?(?:connect|pair|link|add|set ?up)(?: up)? (?:my |a |the |this |another )?(?:phone|iphone|mobile|android|ipad|device|computer|pc)(?: (?:to|with) (?:atlas|you|my computer|the computer|this computer|my pc))?\??$/, () => {
    if (isHost) { A.connectPhone(); return 'Scan the code on screen with your phone camera.'; }
    return api.paired ? H('This phone is already connected to your computer{hon}.') : 'Enter the six digit code shown on your computer to connect.';
  });
  skill('units', /\b(use|switch to|change to|set) (metric|imperial|us|uk|british|american) (units|measurements|system)\b/, m => {
    const u = { metric: 'metric', imperial: 'uk', uk: 'uk', british: 'uk', us: 'us', american: 'us' }[m[2]];
    store.update('profile', p => { p.units = u; });
    return `Switched to ${u === 'metric' ? 'metric' : u === 'us' ? 'US' : 'UK'} units.`;
  });
  skill('homecity', /^(?:set|change) (?:my )?(?:home )?(?:city|location|town|home) to (.+)$|^i live in (.+)$|^my (?:home )?(?:city|town) is (.+)$/, async (m, ctx) => {
    const city = (/(?:to|in|is) (.+)$/i.exec(ctx.t)[1] || '').replace(/[.!]+$/, '').trim();
    const w = await A.weatherFor({ q: city }).catch(() => null);
    store.update('profile', p => { p.city = cap(city); p.lat = null; p.lon = null; });
    return w && !w.error ? `Got it. I'll use ${w.place || cap(city)} for weather.` : `Got it. I'll use ${cap(city)} for weather.`;
  });
  skill('goal', /\b(?:set|change|make|update) my (?:daily )?(calorie|kcal|calories|protein|water) (?:goal|target|limit|allowance)(?: to| at)? (\d+)/, (m, ctx) => {
    const k = /protein/.test(m[1]) ? 'protein' : /water/.test(m[1]) ? 'water' : 'kcal';
    const v = Number(/(\d+)/.exec(numL(ctx).split(/goal|target|limit|allowance/).pop())?.[1] || m[2]);
    store.update('goals', g => { g[k] = v; });
    return k === 'kcal' ? `Daily calorie goal set to ${v.toLocaleString('en-GB')}.` : k === 'protein' ? `Protein goal set to ${v} grams.` : `Water goal set to ${v} glasses.`;
  });
  skill('birthday', /^(?:my birthday is|my birthday'?s|i was born on|set my birthday (?:to|as)?)\s*(.+)$/, (m, ctx) => {
    const f = findDate(ctx.l.replace(/^.*?(?:is|on|as|to)\s+/, ''));
    if (!f) return 'Which date is your birthday? For example, "my birthday is the 3rd of May".';
    const d = f.date;
    const yr = /\b(19|20)\d\d\b/.exec(ctx.l);
    store.update('profile', p => { p.birthday = `${yr ? yr[0] : '0000'}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    return `Noted. Your birthday is the ${ordinal(d.getDate())} of ${d.toLocaleDateString('en-GB', { month: 'long' })}.`;
  });

  // ---------------------------------------------------------------- time and date
  skill('time-in', /\btime (?:is it |now )?in ([a-z .'-]+?)\??$|what time is it in ([a-z .'-]+)/, async m => {
    const place = (m[1] || m[2]).trim();
    let tz = TZ_INDEX.find(([n]) => n === place)?.[1];
    if (!tz && api.online) { const w = await A.weatherFor({ q: place }).catch(() => null); tz = w?.tz; }
    if (!tz) return `I'm not sure which time zone ${cap(place)} is in.`;
    const d = new Date();
    const t = d.toLocaleTimeString('en-GB', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: !P().clock24 }).replace(' ', ' ').toLowerCase();
    const day = d.toLocaleDateString('en-GB', { timeZone: tz, weekday: 'long' });
    const here = d.toLocaleDateString('en-GB', { weekday: 'long' });
    return `It's ${t} in ${place.split(' ').map(cap).join(' ')}${day !== here ? `, on ${day}` : ''}.`;
  });
  skill('time', /^(what'?s the |what is the |tell me the |got the |have you got the )?(current )?time( is it)?( now| right now| please)?\??$|^what time is it( now| right now)?\??$|^time\??$|^what'?s the time$/, () => H(`It's ${clock(now())}{hon}.`));
  skill('date', /^(what'?s |what is )?(today'?s date|the date( today)?|the day( today)?|date)\??$|^what (day|date) is (it|today)( today)?\??$|^what'?s today\??$|^what day of the week is it\??$|^what year is it\??$|^what month is it\??$|week number|what week (is it|of the year)/, (m, ctx) => {
    const d = now();
    if (/year/.test(ctx.l) && !/week/.test(ctx.l)) return `It's ${d.getFullYear()}.`;
    if (/month/.test(ctx.l)) return `It's ${d.toLocaleDateString('en-GB', { month: 'long' })}.`;
    if (/week/.test(ctx.l) && !/day of the week/.test(ctx.l)) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return `It's week ${Math.ceil(((t - y0) / 86400000 + 1) / 7)}.`; }
    return `Today is ${fmtDateSpoken(d)}${/date/.test(ctx.l) ? ', ' + d.getFullYear() : ''}.`;
  });
  skill('dayof', /^what day (?:is|was|will be|does) (.+?)(?: (?:fall )?on)?\??$/, (m, ctx) => {
    const f = findDate(m[1]); if (!f) return null;
    const past = startOfDay(f.date) < startOfDay(now());
    return `${cap(m[1].replace(/^the /, ''))} ${past ? 'was' : 'is'} on a ${f.date.toLocaleDateString('en-GB', { weekday: 'long' })}.`;
  });
  skill('countdown-add', /^(?:add|create|start|set|make) (?:a )?countdown (?:to|for) (.+?) (?:on|for|at) (.+)$/, (m, ctx) => {
    const f = findDate(m[2]); if (!f) return "I didn't catch the date. Try: add a countdown to my holiday on the 12th of March.";
    const label = /(?:to|for) (.+?) (?:on|for|at) /i.exec(ctx.t)[1].replace(/^my /i, '');
    store.add('countdowns', { label, date: dayKey(f.date) });
    const n = daysBetween(now(), f.date);
    return `Countdown added. ${n} day${n === 1 ? '' : 's'} until ${label}.`;
  });
  skill('daysuntil', /^how (?:many (?:days|weeks|sleeps)|long) (?:is it |is there |are there |left |to go )?(?:until|till|til|to|before) (.+?)\??$|^(?:days|sleeps) (?:until|till|to) (.+?)\??$|^countdown to (.+)$|^when is (?:my )?(birthday|christmas|easter|new year|halloween)\??$/, (m, ctx) => {
    const target = (m[1] || m[2] || m[3] || m[4]).replace(/^the /, '');
    const sleeps = /sleeps/.test(ctx.l), weeks = /weeks/.test(ctx.l);
    let date = null, label = target.replace(/^my /, 'your ');
    if (/\bmy birthday\b|^birthday$/.test(target)) {
      const b = P().birthday; if (!b) return 'I don\'t know your birthday yet. Say "my birthday is" followed by the date.';
      const [, mm, dd] = b.split('-').map(Number);
      date = new Date(now().getFullYear(), mm - 1, dd); if (startOfDay(date) < startOfDay(now())) date.setFullYear(date.getFullYear() + 1);
      label = 'your birthday';
    } else {
      const cd = store.d.countdowns.find(c => target.replace(/^my /, '').includes(c.label.toLowerCase()) || c.label.toLowerCase().includes(target.replace(/^my /, '')));
      if (cd) { const [y, mo, d] = cd.date.split('-').map(Number); date = new Date(y, mo - 1, d); label = (/^my /.test(target) ? 'your ' : '') + cd.label; }
      else { const f = findDate(target); if (f) { date = f.date; if (f.label) label = f.label; } }
    }
    if (!date) return `I don't have a date for ${target}. You can say "add a countdown to ${target} on" and the date.`;
    const n = daysBetween(now(), date);
    if (n === 0) return `${cap(label)} is today!`;
    if (n < 0) return `${cap(label)} was ${-n} days ago.`;
    if (weeks) return `${cap(label)} is ${fmtNum(n / 7, 1)} weeks away, ${n} days.`;
    return `${n} ${sleeps ? 'sleep' : 'day'}${n === 1 ? '' : 's'} until ${label}.`;
  });
  skill('age', /^how old am i\??$|^what'?s my age\??$/, () => {
    const b = P().birthday; if (!b || b.startsWith('0000')) return 'Tell me your birthday with the year, for example "my birthday is the 3rd of May 1998".';
    const [y, mm, dd] = b.split('-').map(Number); const d = now();
    let age = d.getFullYear() - y; if (d.getMonth() + 1 < mm || (d.getMonth() + 1 === mm && d.getDate() < dd)) age--;
    return H(`You're ${age}{hon}.`);
  });

  // ---------------------------------------------------------------- timers, stopwatch, alarms, reminders
  skill('timer-query', /\b(how (much time|long)( is)? (left|remaining)|time (left|remaining)|timer status|how'?s (my|the) timer|check (my |the )?timers?|what timers|any timers|how long on (my|the) timer)\b/, () => {
    const ts = A.timers.list();
    if (!ts.length) return 'No timers are running.';
    return ts.map(t => `${t.label ? cap(t.label) + ': ' : ''}${fmtDur((t.end - Date.now()) / 1000)} left`).join('. ') + '.';
  });
  skill('timer-cancel', /\b(cancel|stop|delete|remove|clear|kill|end|turn off) (all )?(the |my |that )?(.*?)\s*timers?\b/, (m, ctx) => {
    const ts = A.timers.list();
    if (!ts.length) return 'There are no timers running.';
    const label = (m[4] || '').replace(/\b(all|the|my|that)\b/g, '').trim();
    if (m[2] || /timers\b/.test(ctx.l) || ts.length === 1 && !label) { ts.forEach(t => A.timers.cancel(t.id)); return ts.length === 1 ? 'Timer cancelled.' : `Cancelled all ${ts.length} timers.`; }
    const t = ts.find(t => label && t.label && (t.label.includes(label) || label.includes(t.label))) || (label ? null : ts.at(-1));
    if (!t) return `I couldn't find a ${label} timer.`;
    A.timers.cancel(t.id);
    return `${t.label ? cap(t.label) + ' timer' : 'Timer'} cancelled.`;
  });
  skill('timer-add', /\badd (.+?) to (the |my )?(.*?)\s*timer\b/, (m, ctx) => {
    const s = parseDuration(m[1]); const ts = A.timers.list(); if (!s || !ts.length) return null;
    const t = ts.find(x => m[3] && x.label?.includes(m[3].trim())) || ts.at(-1);
    A.timers.extend(t.id, s);
    return `Added ${fmtDur(s)}.`;
  });
  skill('timer', ctx => {
    const l = ctx.l;
    if (!/\b(timer|countdown|count down)\b|^(wake me|let me know|tell me) in\b|^\d+(\.\d+)? (minutes?|mins?|seconds?|hours?)( timer)?$/.test(l)) return false;
    if (/\b(cancel|stop|delete|remove|clear|how long|left|remaining)\b/.test(l)) return false;
    const s = parseDuration(l);
    return s ? { s } : (/\btimer\b/.test(l) && /^(set|start|create|make|put)\b/.test(l) ? { s: 0 } : false);
  }, (m, ctx) => {
    if (!m.s) return { text: 'For how long?', pending: { kind: 'timer-duration' }, expectReply: true };
    let label = '';
    const t = ctx.l;
    const SKIP = new Set('set start create make put on up a an the my me new quick please can you could for of and half timer timers countdown minute minutes min mins second seconds sec secs hour hours hr hrs another one'.split(' '));
    let x;
    if ((x = /\b(?:called|named|labelled|labeled|for the|for my)\s+([a-z' ]{2,30}?)(?:\s+(?:for|timer)\b.*)?$/.exec(t)) && !parseDuration(x[1])) label = x[1];
    else if ((x = /([a-z' ]+?)\s+(?:timer|countdown)\b/.exec(t))) label = x[1].trim().split(' ').filter(w => !SKIP.has(w)).slice(-2).join(' ');
    if (/^wake me/.test(t)) label = 'wake up';
    label = label.replace(/^(a|an|the|my)\s+/, '').trim();
    A.timers.add(m.s, label);
    return H(pick([`${label ? cap(label) + ' timer' : 'Timer'} set for ${fmtDur(m.s)}{hon}.`, `${fmtDur(m.s)}${label ? ' for the ' + label : ''}, starting now.`]));
  });
  skill('stopwatch', /\b(start|stop|pause|reset|resume|restart|clear|check)\s+(the |a |my )?stop ?watch\b|\bstop ?watch\s+(start|stop|reset|pause)\b|^stop ?watch$|how long (has|on) (the )?stop ?watch/, (m, ctx) => {
    const act = /reset|clear/.test(ctx.l) ? 'reset' : /stop|pause/.test(ctx.l.replace('stopwatch', '').replace('stop watch', '')) ? 'stop' : /resume/.test(ctx.l) ? 'resume' : /how long|check/.test(ctx.l) ? 'check' : 'start';
    const r = A.stopwatch(act);
    if (act === 'start') return 'Stopwatch started.';
    if (act === 'resume') return 'Stopwatch resumed.';
    if (act === 'reset') return 'Stopwatch reset.';
    return r ? `${act === 'stop' ? 'Stopped at' : 'It says'} ${fmtDur(r / 1000)}.` : 'The stopwatch is not running.';
  });
  skill('focus', /\b(start )?(a |my )?(focus|pomodoro|study|work|deep work|concentration) (session|mode|timer|block)\b|^pomodoro$|^focus (for|mode)\b|^let'?s focus/, (m, ctx) => {
    const s = parseDuration(ctx.l) || 25 * 60;
    A.timers.add(s, 'focus');
    return H(`Focus session started for ${fmtDur(s)}{hon}. I'll let you know when it's time for a break.`);
  });
  skill('alarm-listen', /^(?:stop|quit) listening (?:out )?for (?:smoke )?alarms?$|^(?:don'?t|do not) listen (?:out )?for (?:smoke )?alarms?$|^(?:turn|switch) (?:off|on) (?:the )?(?:smoke )?alarm (?:listener|detector|detection|listening)$|^(?:disable|enable) (?:the )?(?:smoke )?alarm (?:listener|detection|listening)$|^(?:start )?listen(?:ing)? (?:out )?for (?:smoke )?alarms?$/, async (m, ctx) => {
    if (!api.online) return "The alarm listener uses your PC's microphone, so I need your PC for that.";
    const off = /^(?:stop|quit|don'?t|do not|disable)|^(?:turn|switch) off/.test(ctx.l);
    const r = await A.runTool('alarm_listener', { action: off ? 'off' : 'on' }).catch(() => null);
    if (!r) return "I couldn't reach your PC.";
    return off ? "Okay, I've stopped listening for alarms. Say “listen for alarms” to turn it back on."
      : `I'm listening for alarms${r.wake_word_on === false ? ' (once the wake word is on)' : ''}. If a smoke alarm keeps beeping near your PC, I'll tell you here and on your phone.`;
  });
  skill('alarm-list', /\b(what|which|show|list|read|any|check)( are)?( my| the)? alarms\b|do i have (any )?alarms|^(my )?alarms\??$|when is my alarm|what time is my alarm|what alarms/, () => {
    const as = [...store.d.alarms].sort((a, b) => a.at - b.at);
    if (!as.length) return 'You have no alarms set.';
    return `You have ${as.length === 1 ? 'one alarm' : as.length + ' alarms'}: ${listJoin(as.map(a => `${a.repeat ? (a.repeat === 'daily' ? 'every day' : 'weekdays') : relDay(new Date(a.at))} at ${clock(new Date(a.at))}${a.label ? ' for ' + a.label : ''}`))}.`;
  });
  skill('alarm-cancel', /\b(cancel|delete|remove|turn off|disable|clear|stop|switch off) (all |every )?(my |the |that )?((?:\d|[a-z :.]).*?)?\s*alarms?\b/, (m, ctx) => {
    if (/\blisten|\blistener\b|\bdetect|\bsmoke\b/.test(ctx.l)) return null;   // the alarm listener, not your alarms
    const as = store.d.alarms;
    if (!as.length) return 'There are no alarms to cancel.';
    if (m[2] || /alarms\b/.test(ctx.l) || as.length === 1) { const n = as.length; store.set('alarms', []); return n === 1 ? 'Alarm cancelled.' : `All ${n} alarms cancelled.`; }
    const w = extractWhen(ctx.l, now(), { preferAm: true });
    const a = w ? as.find(x => new Date(x.at).getHours() === w.date.getHours() && new Date(x.at).getMinutes() === w.date.getMinutes()) : as.at(-1);
    if (!a) return "I couldn't find that alarm.";
    store.remove('alarms', a.id);
    return `Cancelled your ${clock(new Date(a.at))} alarm.`;
  });
  skill('alarm', /\b(set|create|make|add) (an |a |my )?alarm\b|\bwake me( up)? (at|for|tomorrow)\b|^alarm (for|at)\b|^(get me up|i need to (get|be) up) at\b/, (m, ctx) => {
    const w = extractWhen(ctx.l, now(), { preferAm: true });
    if (!w || w.dur && !/\b(at|for)\b/.test(ctx.l)) return { text: 'What time should I set it for?', pending: { kind: 'alarm-time' }, expectReply: true };
    const repeat = /every ?day|daily|every morning/.test(ctx.l) ? 'daily' : /weekdays|every weekday|monday to friday/.test(ctx.l) ? 'weekdays' : null;
    const lb = /\b(?:called|labelled|named|for)\s+(?!\d)([a-z' ]{3,30})$/.exec(ctx.l);
    store.add('alarms', { at: +w.date, label: lb && !/^(tomorrow|today|the morning|tonight)/.test(lb[1]) ? lb[1] : '', repeat, on: true });
    return H(`Alarm set for ${clock(w.date)} ${repeat ? (repeat === 'daily' ? 'every day' : 'on weekdays') : relDay(w.date)}{hon}.`);
  });

  // ---------------------------------------------------------------- calendar
  const EVENT_TYPES = 'appointment|appt|meeting|call|interview|reservation|booking|lesson|class|session|dinner|lunch|breakfast|brunch|drinks|party|match|game|gig|concert|flight|train|haircut|check ?up|checkup|service|mot|exam|test|date|viewing|delivery|shift|training|practice|rehearsal|ceremony|wedding|funeral|surgery|scan|consultation|course|webinar|presentation|deadline';
  const CAL_WORD = /\b(?:calendar|calender|diary|schedule|agenda)\b/;
  function eventFrom(text, now = new Date()) {
    const key = x => x.toLowerCase().replace(/[^a-z0-9'&.-]/g, '');
    const orig = new Map(String(text).split(/\s+/).map(x => [key(x), x.replace(/[.,!?]+$/, '')]));
    const restore = s => s.split(' ').map(x => orig.get(key(x)) || x).join(' ');
    const w = extractWhen(text, now);
    if (w && !w.dateOnly && !w.dur && !/\d|\b(?:noon|midday|midnight|morning|afternoon|evening|tonight|lunch ?time|tea ?time|dinner ?time)\b/.test(numberize(String(text).toLowerCase(), { loneOne: true }))) { w.dateOnly = true; w.date = startOfDay(w.date); }
    let rest = w ? removeSpans(w.text, w.spans) : String(text).toLowerCase();
    rest = rest
      .replace(/\b(?:can|could|would|will) you\b|\b(?:please|actually|also|just|for me|thanks|thank you|yeah|yes|ok|okay|um|uh|right)\b/g, ' ')
      .replace(/\b(?:save|add|put|stick|pop|log|note|book|schedule|set up|create|make|enter|write|pencil)\b(?:\s+(?:that|this|it|in|an?|the|me))*(?:\s+(?:to|in|into|on|onto)\s+(?:my |the )?(?:calendar|calender|diary|schedule|agenda))?/g, ' ')
      .replace(/\b(?:to|in|into|on|onto) (?:my |the )?(?:calendar|calender|diary|schedule|agenda)\b/g, ' ')
      .replace(/\b(?:my |the |your )?(?:calendar|calender|diary|agenda)\b/g, ' ')
      .replace(/[?]/g, ' ').replace(/\s+/g, ' ').trim();
    let title = '';
    const m = new RegExp(`\\b(?:an?|my|the|our)?\\s*((?:[a-z']+ )?(?:${EVENT_TYPES}))\\b(?:\\s+(with|at|for|in|to)\\s+([a-z0-9' &.-]+?))?(?=$|,|\\.|\\s+(?:and|so|but|because|then|which|cause|cos)\\b)`).exec(rest);
    if (m) {
      const head = m[1].replace(/^(?:made|booked|got|have|had|is|was|an?|my|the)\s+/, '');
      title = head + (m[3] ? ` ${m[2]} ${m[3].trim()}` : '');
    } else {
      title = rest.replace(/^(?:so |and |oh |btw )?(?:(?:i|we)(?: have| got|'ve got|'ve| need to go to| am going to|'m going to| are going to|'re going to|'m off to|'re off to|'m playing|'re playing|'m seeing|'re seeing|'m meeting|'re meeting| booked|'ve booked| made|'ve made)|there'?s|i'?m|we'?re|it'?s)\s+/, '')
        .replace(/^(?:my|a|an|the|our)\s+/, '').replace(/\s+(?:and|so|but|then)$/, '').trim();
      if (title.split(' ').length > 8 || /^(that|this|it|one|them)$/.test(title)) title = '';
    }
    title = restore(title).replace(/\s+/g, ' ').trim();
    return { title: title ? cap(title) : '', w };
  }
  const isCalAdd = l => (CAL_WORD.test(l) && /\b(save|add|put|stick|pop|log|note|book|schedule|enter|write|pencil|set up|create|make)\b/.test(l) && !/\b(what|show|read|check|clear|cancel|delete)\b/.test(l.split(/\b(save|add|put|book|schedule)\b/)[0]))
    || /^(?:add|create|schedule|book|set up|make|new)\s+(?:an?\s+)?(?:new\s+)?(?:appointment|meeting|event|reservation|booking)\b/.test(l);
  skill('event-add', ctx => isCalAdd(ctx.l), async (m, ctx) => {
    let { title, w } = eventFrom(ctx.t);
    if ((!w || !title) && ctx.history?.length) {
      const prev = ctx.history.filter(h => h.role === 'user' && h.content !== ctx.t && !/^(?:what|when|which|where|who|how|cancel|delete|remove|clear|show|list|read|do i|have i|is there|are there)\b/i.test(h.content)).slice(-3).reverse();
      for (const h of prev) {
        const e = eventFrom(h.content);
        if (!w && e.w) w = e.w;
        if (!title && e.title) title = e.title;
        if (w && title) break;
      }
    }
    if ((!w || !title) && api.aiReady) {
      const e = await A.extractEventAI([...(ctx.history || []).filter(h => h.role === 'user').slice(-2).map(h => h.content), ctx.t].join('\n'));
      if (e) { if (!title && e.title) title = e.title; if (!w && e.start) w = { date: new Date(e.start), dateOnly: !!e.allDay }; }
    }
    if (!w) return { text: H(title ? `${title}. When is it{hon}?` : `What's it for, and when is it{hon}?`), pending: { kind: 'event-time', title }, expectReply: true };
    if (!title) title = 'Event';
    return A.addEvent(title, w.date, !!w.dateOnly, /\b(can|could|would) you\b/i.test(ctx.raw));
  });
  A.eventFrom = eventFrom;
  const OFFER_TYPED = /^(?:so |and |oh |btw )?(?:i have|i'?ve got|i got|we have|we'?ve got|there'?s|i booked|i'?ve booked|we'?ve booked|i made|i'?ve made) (?:an? |my |the |our )?[a-z' ]{0,24}\b(?:appointment|meeting|interview|exam|reservation|booking|flight|shift|lesson|class)\b.*\b(?:at \d|on \w+|tomorrow|today|tonight|next \w+|\d(?:am|pm))/;
  const OFFER_ANY = /^(?:so |and |oh |btw )?(?:i have|i'?ve got|i got|we have|we'?ve got|i booked|i'?ve booked|we'?ve booked|i'?m going to|we'?re going to|i'?m off to|we'?re off to|i'?m playing|we'?re playing|i'?m seeing|we'?re seeing|i'?m meeting|we'?re meeting) (?!to\b|be\b|bed\b|sleep\b|work on\b|go to (?:bed|sleep)\b)/;
  skill('event-offer', ctx => OFFER_TYPED.test(ctx.l) ? 'typed' : OFFER_ANY.test(ctx.l) && 'any', (m, ctx) => {
    const { title, w } = eventFrom(ctx.t);
    if (!w || w.dur || (w.dateOnly ? +w.date < +startOfDay(new Date()) : +w.date < Date.now() - 60e3)) return null;
    if (m === 'any' && (!title || w.dateOnly || title.split(' ').length > 6)) return null;
    const name = title || 'Event';
    return { text: H(`Shall I add that to your calendar{hon}? ${name}, ${w.dateOnly ? relDay(w.date) : fmtWhen(w.date)}.`), pending: { kind: 'confirm', run: () => A.addEvent(name, w.date, !!w.dateOnly) }, chips: ['Yes', 'No'], expectReply: true };
  });
  const dayRange = (l, now = new Date()) => {
    const sod = startOfDay(now);
    if (/\btomorrow\b/.test(l)) return [addDays(sod, 1), addDays(sod, 2), 'tomorrow'];
    if (/\b(today|tonight)\b/.test(l)) return [sod, addDays(sod, 1), 'today'];
    if (/\b(this |the )?weekend\b/.test(l)) { const sat = addDays(sod, (6 - sod.getDay() + 7) % 7); return [sat, addDays(sat, 2), 'this weekend']; }
    if (/\bnext week\b/.test(l)) { const mon = addDays(sod, ((8 - sod.getDay()) % 7) || 7); return [mon, addDays(mon, 7), 'next week']; }
    const dm = new RegExp(`\\b(${DAYS.join('|')})\\b`).exec(l);
    if (dm) { let diff = (DAYS.indexOf(dm[1]) - sod.getDay() + 7) % 7; const d = addDays(sod, diff); return [d, addDays(d, 1), diff === 0 ? 'today' : 'on ' + cap(dm[1])]; }
    return [new Date(now.getTime() - 3600e3), addDays(sod, 8), 'coming up'];
  };
  skill('event-when', /^when(?:'s| is) (?:my|the) (.+?)\??$/, m => {
    const qw = words(m[1].replace(/\b(appointment|meeting|event)\b/g, ' ')).filter(Boolean);
    const ev = store.d.events.filter(e => e.start > Date.now() - 3600e3).sort((a, b) => a.start - b.start)
      .find(e => qw.length ? qw.some(w => words(e.title).includes(w)) : /appointment|meeting/.test(m[1]) && /appointment|meeting/i.test(e.title));
    if (!ev) return null;
    return `${ev.title} is ${ev.allDay ? relDay(new Date(ev.start)) : fmtWhen(new Date(ev.start))}.`;
  });
  skill('event-list', ctx => {
    const l = ctx.l;
    if (isCalAdd(l)) return false;
    return (CAL_WORD.test(l) && /\b(what|what'?s|anything|show|read|check|list|look|any)\b/.test(l)) || /^(?:my )?(?:calendar|diary|schedule|agenda)\??$/.test(l)
      || /^(?:do i have|have i got|is there) (?:anything|any (?:appointments|meetings|plans|events))\b/.test(l) || /^what (?:appointments|meetings|events|plans) (?:do i have|have i got)\b/.test(l)
      || /^what(?:'s| is| have i got| do i have) (?:on |planned )?(?:tomorrow|this weekend|next week|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\??$/.test(l);
  }, (m, ctx) => {
    const [from, to, label] = dayRange(ctx.l);
    const evs = store.d.events.filter(e => e.start >= +from && e.start < +to).sort((a, b) => a.start - b.start);
    if (!evs.length) return label === 'coming up' ? 'Your calendar is clear for the next week.' : `Nothing in your calendar ${label}.`;
    const lines = evs.map(e => `${e.title} ${e.allDay ? (label === 'coming up' ? relDay(new Date(e.start)) : 'all day') : (label === 'coming up' ? fmtWhen(new Date(e.start)) : 'at ' + fmtTime(new Date(e.start), P().clock24))}`);
    return { text: `${label === 'coming up' ? 'Coming up' : cap(label)}: ${listJoin(lines)}.`, card: { type: 'list', title: 'Calendar', items: lines.map(cap) } };
  });
  skill('event-cancel', /^(?:cancel|delete|remove|scrap) (?:my |the |that )?(.+?) (?:appointment|meeting|event|booking|reservation)$|^(?:cancel|delete|remove|scrap) (?:the |my )?(?:event|appointment|meeting) (?:called |for |with |at )?(.+)$|^(?:clear|empty|wipe) (?:my |the )?(?:calendar|diary|schedule)$/, (m, ctx) => {
    if (/^(clear|empty|wipe)/.test(ctx.l)) return { text: `Delete all ${store.d.events.length} events from your calendar?`, pending: { kind: 'confirm', run: () => { store.set('events', []); return 'Your calendar is clear.'; } }, chips: ['Yes', 'No'], expectReply: true };
    const qw = words(m[1] || m[2] || '');
    const ev = store.d.events.filter(e => e.start > Date.now() - 3600e3).sort((a, b) => a.start - b.start).find(e => qw.some(w => words(e.title).includes(w)));
    if (!ev) return null;
    store.remove('events', ev.id);
    return `Cancelled ${ev.title}${ev.allDay ? '' : ' ' + fmtWhen(new Date(ev.start))}. If it's also in your phone's calendar, delete it there too.`;
  });

  skill('snooze', /^snooze( it| the alarm)?( for (.+))?$/, (m, ctx) => A.snooze(parseDuration(ctx.l) || 540) ? `Snoozing for ${fmtDur(parseDuration(ctx.l) || 540)}.` : 'Nothing is ringing.');
  skill('reminder-list', /\b(what|which|show|list|read|any|check)( are)?( my| the)? reminders\b|do i have (any )?reminders|^(my )?reminders\??$|what (did|do) i (ask|need) you to remind me/, () => {
    const rs = store.d.reminders.filter(r => !r.done).sort((a, b) => (a.at || 9e15) - (b.at || 9e15));
    if (!rs.length) return 'You have no reminders.';
    return { text: `You have ${rs.length === 1 ? 'one reminder' : rs.length + ' reminders'}: ${listJoin(rs.slice(0, 6).map(r => `${r.text}${r.at ? ' ' + fmtWhen(new Date(r.at)) : ''}`))}.` };
  });
  skill('reminder-clear', /\b(clear|delete|remove|cancel) (all )?(my |the )?reminders\b/, () => { const n = store.d.reminders.length; store.set('reminders', []); return n ? `Cleared ${n} reminder${n === 1 ? '' : 's'}.` : 'There were no reminders.'; });
  skill('reminder', /^remind me\b|^(set|create|add|make) (a |an )?reminder\b|^reminder\b|^don'?t let me forget\b/, (m, ctx) => {
    let text = ctx.t.replace(/^(remind me|(set|create|add|make) (a |an )?reminder|reminder|don'?t let me forget)\s*/i, '').replace(/^(to|about|that|for|:)\s+/i, '');
    const w = extractWhen(text, now());
    if (w) {
      const orig = new Map(text.split(/\s+/).map(x => [x.toLowerCase().replace(/[^a-z0-9']/g, ''), x.replace(/[.,!?]+$/, '')]));
      text = removeSpans(w.text, w.spans).split(' ').map(x => orig.get(x.replace(/[^a-z0-9']/g, '')) || x).join(' ');
    }
    text = text.replace(/^(to|about|that|for)\s+/i, '').replace(/\s+(to|about|that|and)$/i, '').replace(/\bmy\b/gi, 'your').replace(/[.!?]+$/, '').trim();
    if (!text) return { text: 'What should I remind you about?', pending: { kind: 'reminder-text', at: w ? +w.date : null }, expectReply: true };
    if (!w) return { text: `When should I remind you to ${text}?`, pending: { kind: 'reminder-time', text }, expectReply: true };
    store.add('reminders', { text: cap(text), at: +w.date, done: false });
    return H(`I'll remind you to ${text} ${w.dur ? 'in ' + fmtDur(w.dur) : fmtWhen(w.date)}{hon}.`);
  });

  // ---------------------------------------------------------------- lists, notes, memory, contacts
  const listAdd = (key, label, items) => {
    store.update(key, arr => { items.forEach(t => arr.push({ id: uid(), text: cap(t), done: false, t: Date.now() })); });
    return H(`Added ${listJoin(items)} to your ${label}{hon}.`);
  };
  const splitItems = s => s.replace(/[.!?]+$/, '').split(/\s*,\s*|\s+and\s+|\s*&\s*/).map(x => x.replace(/^(some|a|an|the|more)\s+/i, '').trim()).filter(Boolean);
  skill('shop-add', /^(?:please )?(?:add|put|stick|pop) (.+?) (?:to|on|onto) (?:my |the )?(?:shopping|grocery|groceries) ?list$|^we need (?:some |more )?(.+)$|^we'?re (?:out of|low on|running low on) (.+)$|^i need to buy (.+)$|^(?:add to |)shopping list[:,]? (.+)$/, (m, ctx) => {
    const raw = /^(?:please )?(?:add|put|stick|pop) (.+?) (?:to|on|onto) (?:my |the )?(?:shopping|grocery|groceries) ?list$|^we need (?:some |more )?(.+)$|^we'?re (?:out of|low on|running low on) (.+)$|^i need to buy (.+)$|^(?:add to |)shopping list[:,]? (.+)$/i.exec(ctx.t);
    return listAdd('shopping', 'shopping list', splitItems(raw.slice(1).find(Boolean)));
  });
  skill('todo-add', /^(?:please )?(?:add|put) (.+?) (?:to|on|onto) (?:my |the )?(?:to ?-?do|todo|task|tasks)(?: list)?$|^(?:add (?:a )?|new |create (?:a )?)(?:task|to ?-?do)[:,]? (.+)$|^remember to (.+)$|^i (?:need|have|must) to (.+?) (?:at some point|sometime|later|this week)$/, (m, ctx) => {
    const raw = /^(?:please )?(?:add|put) (.+?) (?:to|on|onto) (?:my |the )?(?:to ?-?do|todo|task|tasks)(?: list)?$|^(?:add (?:a )?|new |create (?:a )?)(?:task|to ?-?do)[:,]? (.+)$|^remember to (.+)$|^i (?:need|have|must) to (.+?) (?:at some point|sometime|later|this week)$/i.exec(ctx.t);
    const item = raw.slice(1).find(Boolean).replace(/[.!?]+$/, '');
    return listAdd('todos', 'to-do list', [item]);
  });
  const readList = (key, label) => {
    const items = store.d[key].filter(x => !x.done);
    if (!items.length) return { text: `Your ${label} is empty.` };
    return { text: `Your ${label} has ${items.length} item${items.length === 1 ? '' : 's'}: ${listJoin(items.map(x => x.text.toLowerCase()))}.`, card: { type: 'list', title: cap(label), items: items.map(x => x.text) } };
  };
  skill('shop-read', /\b(what'?s|what is|read|show|check)( me)? (on |in )?(my |the )?(shopping|grocery|groceries) ?list|^(my )?shopping list\??$|what do (i|we) need (to buy|from the shop)/, () => readList('shopping', 'shopping list'));
  skill('todo-read', /\b(what'?s|what is|read|show|check)( me)? (on |in )?(my |the )?(to ?-?do|todo|task|tasks)( list)?\b|^(my )?(to ?-?do|todo|tasks?)( list)?\??$|what do i (need|have) to do/, () => readList('todos', 'to-do list'));
  const sameWord = (a, b) => a === b || a.replace(/(?:es|s)$/, '') === b.replace(/(?:es|s)$/, '') || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
  const findTick = (key, q, strict) => {
    const qw = words(q).filter(w => !/^(?:new|some|today|now|just|finally|already|got|bought)$/.test(w));
    let best = null, score = 0;
    for (const it of store.d[key]) {
      if (it.done) continue;
      const iw = words(it.text);
      if (!iw.length || (strict && !qw.some(w => sameWord(iw.at(-1), w)))) continue;
      const sc = qw.filter(w => iw.some(x => sameWord(x, w))).length;
      if (sc > score) { score = sc; best = it; }
    }
    return best;
  };
  const markDone = (key, it) => store.update(key, arr => { const x = arr.find(y => y.id === it.id); if (x) x.done = true; });
  const tick = (key, label, q) => { const it = findTick(key, q); if (!it) return null; markDone(key, it); return `Ticked off ${it.text.toLowerCase()}.`; };
  skill('tick', /^(?:mark|tick|check|cross)(?: off)? (.+?)(?: (?:as )?(?:done|complete|completed|finished|off))?$|^i(?:'ve| have)? (?:done|finished|completed|bought|got) (?:the )?(.+)$|^(?:complete|finish) (?:the )?task (.+)$/, (m, ctx) => {
    const q = (m[1] || m[2] || m[3]).replace(/\b(off|from|on) (my |the )?(to ?-?do|shopping|task)? ?list\b/, '').trim();
    if (m[2] && /^i(?:'ve| have)? (?:bought|got)\b/.test(ctx.l)) {
      const done = [];
      for (const part of q.split(/\s*(?:,|\band\b|&|\bplus\b)\s*/).filter(Boolean)) { const it = findTick('shopping', part, true); if (it && !done.includes(it)) { markDone('shopping', it); done.push(it); } }
      return done.length ? `Ticked off ${listJoin(done.map(x => x.text.toLowerCase()))}.` : null;
    }
    return tick(/shopping/.test(ctx.l) ? 'shopping' : 'todos', '', q) || tick('shopping', '', q) || tick('todos', '', q) || null;
  });
  skill('list-remove', /^(?:remove|delete|take) (.+?) (?:off|from) (?:my |the )?(shopping|grocery|to ?-?do|todo|task) ?list$/, m => {
    const key = /shop|grocer/.test(m[2]) ? 'shopping' : 'todos';
    const qw = words(m[1]);
    const it = store.d[key].find(x => words(x.text).some(w => qw.includes(w)));
    if (!it) return `${cap(m[1])} isn't on the list.`;
    store.remove(key, it.id);
    return `Removed ${it.text.toLowerCase()}.`;
  });
  skill('list-clear', /^(?:clear|empty|wipe|reset|delete) (?:my |the )?(shopping|grocery|to ?-?do|todo|task)s? ?(list)?$|^clear (?:the )?(completed|done|finished|ticked) (?:items|tasks)$/, (m, ctx) => {
    if (m[3]) { store.update('todos', a => a.filter(x => !x.done)); store.update('shopping', a => a.filter(x => !x.done)); return 'Cleared the finished items.'; }
    const key = /shop|grocer/.test(m[1]) ? 'shopping' : 'todos';
    return { text: `Clear your whole ${key === 'shopping' ? 'shopping' : 'to-do'} list?`, pending: { kind: 'confirm', run: () => { store.set(key, []); return 'Done. The list is empty.'; } }, chips: ['Yes', 'No'], expectReply: true };
  });

  // ---------------------------------------------------------------- your own named lists
  const BUILTIN_LIST = /^(?:shopping|grocery|groceries|to ?-?do|todo|task|tasks)$/;
  const listName = s => s.toLowerCase().replace(/^(?:my|the|a|an)\s+/, '').replace(/\s+list$/, '')
    .replace(/^(?:everything|all the things|all|things|stuff)\s+(?:that\s+)?(?:(?:i|we)(?:'m| am|'re| are)?\s+)?(?:need|have|want|going|gonna)?\s*(?:to\s+)?/, '').trim() || 'my list';
  skill('list-create', /^(?:start|create|make|begin|open|new) (?:a |an |my )?(?:new )?(?:list (?:called|named|for|of) (.+)|(.+?) list)$/, m => {
    const name = listName(m[1] || m[2]);
    if (BUILTIN_LIST.test(name)) return `You already have a ${name} list.`;
    store.update('lists', ls => { if (!ls[name]) ls[name] = []; });
    return H(`Started your ${name} list{hon}. Say "add" and an item to "my ${name} list".`);
  });
  skill('list-add', ctx => {
    const m = /^(?:please )?(?:add|put|stick|pop) (.+?) (?:to|on|onto) (?:my |the |our )?(.+?) list$/i.exec(ctx.t);
    return m && !BUILTIN_LIST.test(listName(m[2])) ? m : false;
  }, m => {
    const name = listName(m[2]);
    const items = splitItems(m[1]);
    store.update('lists', ls => { ls[name] = ls[name] || []; items.forEach(t => ls[name].push({ id: uid(), text: cap(t), done: false, t: Date.now() })); });
    return H(`Added ${listJoin(items)} to your ${name} list{hon}.`);
  });
  skill('list-read', ctx => {
    const m = /^(?:what'?s|what is|read|show|check|read me)(?: me)? (?:on |in )?(?:my |the |our )?(.+?) list\??$/.exec(ctx.l);
    return m && store.d.lists[listName(m[1])] ? m : false;
  }, m => {
    const name = listName(m[1]), items = store.d.lists[name].filter(x => !x.done);
    if (!items.length) return `Your ${name} list is empty.`;
    return { text: `Your ${name} list: ${listJoin(items.map(x => x.text.toLowerCase()))}.`, card: { type: 'list', title: cap(name), items: items.map(x => x.text) } };
  });
  skill('list-delete', ctx => {
    const m = /^(?:delete|remove|clear|bin|scrap) (?:my |the |our )?(.+?) list$/.exec(ctx.l);
    return m && store.d.lists[listName(m[1])] ? m : false;
  }, m => {
    const name = listName(m[1]);
    return { text: `Delete your ${name} list?`, pending: { kind: 'confirm', run: () => { store.update('lists', ls => { delete ls[name]; }); return `Deleted your ${name} list.`; } }, chips: ['Yes', 'No'], expectReply: true };
  });
  skill('list-names', /^(?:what|which) lists (?:do i have|have i got)\??$|^(?:show|read) (?:me )?(?:all )?my lists$/, () => {
    const names = ['shopping', 'to-do', ...Object.keys(store.d.lists)];
    return `You have these lists: ${listJoin(names)}.`;
  });

  // ---------------------------------------------------------------- 4.5: where I parked (this phone's location: works with the PC off)
  const compass = (a, b) => {
    const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
    const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
    return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((Math.atan2(y, x) / r) + 360) % 360 / 45) % 8];
  };
  const PARK_RE = /^(?:please )?(?:remember|save|note|mark|log|pin)(?: down)? (?:where i(?:'ve| have)? parked|where i(?:'ve| have)? left the car|my parking (?:spot|space)|where (?:my|the) car is)(?:[,:]? (.+))?$|^i(?:'ve| have)? (?:just )?parked(?: the car| up)?(?:[,:]? (.+))?$/i;
  skill('park', PARK_RE, async (m, ctx) => {
    const raw = PARK_RE.exec(ctx.t) || m;
    const note = cap(String(raw[1] || raw[2] || '').replace(/^(?:it'?s |it is )/i, '').replace(/[.!]+$/, '').trim());
    const pos = await A.gps().catch(() => null);
    if (!pos && !note) return "I couldn't get your location. Tell me where it is instead, like “I parked on level 3 by the lifts”.";
    store.set('parking', { t: Date.now(), lat: pos?.lat ?? null, lon: pos?.lon ?? null, acc: pos?.acc ?? null, note, until: null });
    return H(`Got it{hon}. I've saved where you parked${note ? ': ' + note : ''}.`) + (pos ? '' : " I couldn't get your exact location, so I've kept just that.");
  });
  skill('park-find', /^(?:where (?:did i|have i|i) (?:park|parked)(?: the car| it)?|where did i leave (?:the|my) car|where(?:'s| is) (?:my|the) car(?: parked)?|find my car|take me (?:back )?to (?:my|the) car|where am i parked|how far (?:away )?is (?:my|the) car)\??$/, async () => {
    const p = store.d.parking;
    if (!p) return null;   // nothing saved here: memory may have it ("remember that my car is on level 3")
    const ago = fmtDur(Math.round((Date.now() - p.t) / 60000) * 60 || 60);
    const note = p.note ? ` ${p.note.replace(/[.]?$/, '.')}` : '';
    const meter = p.until && p.until > Date.now() ? ` Your parking runs out at ${clock(new Date(p.until))}.` : '';
    if (p.lat == null) return `You parked ${ago} ago.${note}${meter}`;
    const here = await A.gps().catch(() => null);
    const apple = /iPhone|iPad|Mac/.test(navigator.userAgent);
    const url = apple ? `https://maps.apple.com/?daddr=${p.lat},${p.lon}&dirflg=w` : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=walking`;
    let where = '';
    if (here) {
      const m = distKm(here.lat, here.lon, p.lat, p.lon) * 1000;
      where = m < 40 ? "You're right by it. " : `It's about ${m < 1000 ? Math.round(m / 10) * 10 + ' metres' : fmtNum(m / 1000, 1) + ' km'} ${compass(here, p)} of you, around ${Math.max(1, Math.round(m / 80))} minute${Math.round(m / 80) > 1 ? 's' : ''} on foot. `;
    }
    return { text: `${where}You parked ${ago} ago.${note}${meter}`, card: { type: 'link', url, label: 'Walk to your car' } };
  });
  skill('park-meter', /^(?:i(?:'ve| have)? (?:got|paid for|bought|paid)|i have|i got|there'?s) (.+?) (?:left )?(?:on|of) (?:the |my )?(?:meter|ticket|parking(?: ticket)?)$|^i(?:'ve| have)? (?:paid for|got|bought|paid) (.+?) (?:of )?parking$|^i(?:'m| am) parked (?:here )?for (.+)$|^(?:my )?(?:parking(?: ticket)?|ticket|meter|pay and display) (?:runs out|ends|expires|is up|finishes|runs till|runs until|lasts till|is until|is till) (?:at )?(.+)$/, (m, ctx) => {
    let until = null;
    const dur = m[1] || m[2] || m[3];
    if (dur) { const sec = parseDuration(dur); if (sec) until = new Date(Date.now() + sec * 1000); }
    else { const w = extractWhen(m[4], now()); if (w?.date) until = w.date; }
    if (!until || until <= now()) return null;
    const total = (until - now()) / 60000, before = total < 30 ? 5 : 10;
    const at = new Date(+until - before * 60000);
    store.add('reminders', { text: `Your parking runs out at ${clock(until)}. Time to move the car or top it up.`, at: +at, done: false, parking: true });
    if (store.d.parking) store.update('parking', x => { x.until = +until; });
    else store.set('parking', { t: Date.now(), lat: null, lon: null, note: '', until: +until });
    return `I'll remind you at ${clock(at)}, ${before} minutes before your parking runs out at ${clock(until)}.`;
  });
  skill('park-clear', /^(?:forget|clear|delete) (?:where i parked|my parking(?: spot| space)?|the parking(?: spot)?)$|^i(?:'ve| have)? (?:moved|got back to|picked up) (?:the|my) car$/, () => {
    store.set('parking', null);
    store.update('reminders', arr => arr.filter(r => !(r.parking && !r.done)));
    return 'Okay, parking spot cleared.';
  });

  // ---------------------------------------------------------------- 4.5: money (spending, budgets, IOUs; works with the PC off)
  const splitIou = s => {
    const fm = /^(.+?)(?: (?:for|from) (.+))?$/.exec(s.trim());
    const words = fm[1].split(' ');
    for (let i = 1; i <= Math.min(3, words.length - 1); i++) {
      const amt = parseMoney(words.slice(i).join(' '));
      if (amt != null && !/^(a|an|the|me|you|is|was)$/.test(words[i - 1])) return { who: words.slice(0, i).join(' '), amt, what: fm[2] || '' };
    }
    return null;
  };
  const openIou = (who, dir) => (store.d.ious || []).some(x => !x.settled && x.dir === dir && x.who.toLowerCase() === String(who).replace(/^my /, '').toLowerCase());
  skill('iou-settle', ctx => {   // only someone with money owing: "she sent me back the photos" isn't about money
    let m = /^(.+?) (?:paid|has paid|gave|sent|transferred) me(?: (.+?))? back(?: (.+))?$/.exec(ctx.l);
    if (m && !/^i$/.test(m[1])) return openIou(m[1], 'owes_me') ? { who: m[1].replace(/^my /, ''), amt: parseMoney(m[2] || m[3] || ''), dir: 'owes_me' } : false;
    m = /^i(?:'ve| have)? (?:paid|given|sent|transferred) (.+?) back(?: (.+))?$/.exec(ctx.l);
    if (!m) return false;
    const sp = m[2] ? { who: m[1], amt: parseMoney(m[2]) } : (splitIou(m[1]) || { who: m[1], amt: null });
    return openIou(sp.who, 'i_owe') ? { who: sp.who.replace(/^my /, ''), amt: sp.amt, dir: 'i_owe' } : false;
  }, m => settleIou(m.who, m.amt, m.dir));
  skill('iou-add', ctx => {
    let m = /^(.+?) owes me (.+?)(?: (?:for|from) (.+))?$/.exec(ctx.l);
    if (m) { const amt = parseMoney(m[2]); return amt == null ? false : { who: m[1], amt, what: m[3] || '', dir: 'owes_me' }; }
    m = /^i owe (.+)$/.exec(ctx.l);
    const sp = m && splitIou(m[1]);
    return sp ? { ...sp, dir: 'i_owe' } : false;
  }, m => addIou(m.who.replace(/^my /, ''), m.amt, m.dir, m.what.replace(/^(?:the|a|an) /, '')));
  skill('iou-one', /^how much (?:does|do) (.+?) owe me\??$|^how much do i owe (.+?)\??$|^do i owe (.+?) (?:anything|money)\??$|^does (.+?) owe me (?:anything|money)\??$/, m => iouWith(m[1] || m[2] || m[3] || m[4]));
  skill('iou-list', /^(?:who owes me(?: money| anything)?|what am i owed|how much am i owed|who do i owe(?: money)?|what do i owe|how much do i owe|(?:my |any )?ious?)\??$/, (m, ctx) =>
    iouSummary(/^(?:who|what|how much) do i owe/.test(ctx.l) ? 'i_owe' : /^who owes|am i owed/.test(ctx.l) ? 'owes_me' : null));
  skill('spend-undo', /^(?:undo|delete|remove|scrap)(?: that| the)?(?: last)? (?:spend|spending|purchase|expense|payment)(?: entry)?$|^i didn'?t spend that$/, () => undoSpend());
  skill('spend', ctx => {
    const m = /^(?:i(?:'ve| have)? (?:just )?(?:spent|paid)|spent|paid) (.+?)(?: (?:on|for|at|in) (.+))?$/.exec(ctx.l);
    if (!m) return false;
    const amt = parseMoney(m[1]);
    return amt == null ? false : { amt, what: (m[2] || '').replace(/^(?:a|an|the|some|my) /, '').trim() };
  }, m => logSpend(m.amt, m.what));
  const PERIOD = '(today|yesterday|this week|last week|this month|last month|this year|so far(?: this week)?)';
  skill('spend-summary', new RegExp(`^(?:how much (?:have i|did i|i'?ve|i) (?:spent|spend)|what (?:have i|did i) (?:spent|spend)(?: money)?|(?:show me |what'?s )?my spending|spending)(?: (?:on|for) (.+?))?(?: ${PERIOD})?\\??$`), m => {
    let cat = null;
    if (m[1]) { cat = categoryNamed(m[1]); if (cat === 'other') cat = null; }
    const period = !m[2] || /^so far/.test(m[2]) ? 'this week' : m[2];
    return spendSummary(period, cat);
  });
  skill('budget', /^(?:set|make|give me|put|change)(?: me)? (?:a |my )?(?:weekly )?budget (?:of|to|at) (.+?)(?: a week| per week| weekly| each week)?(?: (?:for|on) (.+?))?(?: a week| per week)?$|^(?:my )?(?:weekly )?budget (?:for|on) (.+?) (?:is|of|to) (.+?)(?: a week| per week)?$|^(?:remove|delete|clear|cancel|stop) (?:my |the )?(?:(.+?) )?budget$/, m => {
    if (m[5] !== undefined || /budget$/.test(m[0]) && !m[1] && !m[4]) return setBudget(0, m[5] || '');
    const amt = parseMoney(m[1] || m[4]);
    if (amt == null) return null;
    return setBudget(amt, m[2] || m[3] || '');
  });

  // ---------------------------------------------------------------- 4.5: dictation and taking notes (the PC's microphone)
  skill('dictate', /^(?:start |begin |turn on )?(?:dictat(?:e|ing|ion)(?: mode)?|type (?:what|everything) i say|type for me|voice typing)$|^(?:stop|end|finish|turn off) (?:dictating|dictation|typing|voice typing)$/, async (m, ctx) => {
    if (!isHost) return null;   // on the phone the AI takes it (it uses the PC's microphone)
    const stop = /^(?:stop|end|finish|turn off)/.test(ctx.l);
    const r = await A.runTool('dictation', { action: stop ? 'stop' : 'start' }).catch(e => ({ error: e.message }));
    if (r.error) return r.error;
    if (stop) return r.stopped ? `Dictation off${r.words_typed ? `: ${r.words_typed} words typed` : ''}.` : "I wasn't dictating.";
    return { text: 'Dictation on. Click where you want the words and talk; say “comma”, “full stop” or “new line”, “scratch that” to delete, and “stop dictating” when you’re done.', say: 'Dictation on. Go ahead.' };
  });
  skill('scribe', /^(?:start |begin )?(?:taking|take|make|keep) (?:some )?notes(?: (?:of|on|for|during|in) (?:this|the|my|our) (?:meeting|lecture|call|conversation|class|lesson|chat))?$|^(?:start|begin) (?:note ?taking|the notes)$|^(?:stop|end|finish) (?:taking )?(?:the )?notes$|^(?:stop|end) note ?taking$/, async (m, ctx) => {
    if (!isHost) return null;
    const stop = /^(?:stop|end|finish)/.test(ctx.l);
    const r = await A.runTool('take_notes', { action: stop ? 'stop' : 'start' }).catch(e => ({ error: e.message }));
    if (r.error) return r.error;
    if (!stop) return { text: "I'm taking notes. Everything said near the PC goes down until you say “stop taking notes”; then I'll write it up with the action points.", say: "I'm taking notes." };
    if (r.was_on === false) return "I wasn't taking notes.";
    if (!r.saved_to_notes) return r.note || 'Stopped.';
    return { text: `Saved to your notes: ${r.title}.${r.actions?.length ? ' To do: ' + r.actions.join('; ') + '.' : ''}`, card: { type: 'list', title: r.title, items: String(r.summary || '').split('\n').map(x => x.replace(/^- /, '')).filter(Boolean).concat((r.actions || []).map(a => 'To do: ' + a)) } };
  });

  skill('note-add', /^(?:take|make|write|create|add|save)(?: me)? (?:a |an )?note(?: that| saying| to say| of)?[:,]? (.+)$|^note(?: that)?[:,]? (.+)$|^(?:jot|write) (?:this |that )?down[:,]? (.+)$/, (m, ctx) => {
    const raw = /^(?:take|make|write|create|add|save)(?: me)? (?:a |an )?note(?: that| saying| to say| of)?[:,]? (.+)$|^note(?: that)?[:,]? (.+)$|^(?:jot|write) (?:this |that )?down[:,]? (.+)$/i.exec(ctx.t);
    const text = cap(raw.slice(1).find(Boolean).trim());
    store.add('notes', { text });
    return H(pick(['Noted{hon}.', "I've saved that note{hon}.", 'Got it. Note saved.']));
  });
  skill('note-empty', /^(?:take|make|write|create) (?:a |an )?note$/, () => ({ text: 'What should the note say?', pending: { kind: 'note-text' }, expectReply: true }));
  skill('note-read', /\b(read|show|what are|what'?s in|list|check)( me)? (all )?(my |the )?(last |latest |recent )?notes?\b|^(my )?notes\??$|how many notes/, (m, ctx) => {
    const ns = store.d.notes;
    if (!ns.length) return 'You have no notes.';
    if (/last|latest|recent/.test(ctx.l) && !/notes\b/.test(ctx.l)) return `Your last note says: ${ns.at(-1).text}`;
    const recent = [...ns].reverse().slice(0, 5);
    return { text: `You have ${ns.length} note${ns.length === 1 ? '' : 's'}. ${recent.map((n, i) => (i ? 'Then: ' : 'Most recent: ') + n.text).join('. ')}`, card: { type: 'list', title: 'Notes', items: recent.map(n => n.text) } };
  });
  skill('note-del', /\b(delete|remove|scrap|erase) (the |my )?(last|latest|previous) note\b/, () => { const n = store.d.notes.at(-1); if (!n) return 'There are no notes.'; store.remove('notes', n.id); return `Deleted the note: ${n.text}`; });
  skill('note-clear', /\b(clear|delete|remove|erase) (all )?(my |the )?notes\b/, () => ({ text: `Delete all ${store.d.notes.length} notes?`, pending: { kind: 'confirm', run: () => { store.set('notes', []); return 'All notes deleted.'; } }, chips: ['Yes', 'No'], expectReply: true }));
  skill('remember', /^(?:please )?remember (?:that )?(?!to\b)(.+)$|^(?:don'?t forget|keep in mind|note to self)(?: that)?[:,]? (.+)$/, (m, ctx) => {
    const raw = /remember (?:that )?(.+)$|(?:don'?t forget|keep in mind|note to self)(?: that)?[:,]? (.+)$/i.exec(ctx.t);
    const text = cap((raw[1] || raw[2]).replace(/[.!]+$/, ''));
    store.add('memory', { text });
    return H(pick(["I'll remember that{hon}.", 'Committed to memory{hon}.', 'Noted. I won\'t forget.']));
  });
  skill('memory-list', /^what do you (remember|know)( about me)?\??$|^what have i told you( about me)?\??$/, () => {
    const ms = store.d.memory;
    if (!ms.length) return 'Nothing yet. Say "remember that" followed by anything you want me to keep.';
    return { text: `Here's what I remember: ${ms.slice(-8).map(m => m.text).join('. ')}.`, card: { type: 'list', title: 'Things I remember', items: ms.map(m => m.text) } };
  });
  skill('forget', /^forget (?:that |about )?(.+)$/, (m, ctx) => {
    if (/^(everything|all of it|it all)$/.test(m[1])) return { text: 'Forget everything you asked me to remember?', pending: { kind: 'confirm', run: () => { store.set('memory', []); return 'Done. My memory is clear.'; } }, chips: ['Yes', 'No'], expectReply: true };
    const qw = words(m[1]);
    const hit = store.d.memory.map(x => ({ x, s: words(x.text).filter(w => qw.includes(w)).length })).sort((a, b) => b.s - a.s)[0];
    if (!hit || !hit.s) return "I don't remember anything like that.";
    store.remove('memory', hit.x.id);
    return `Forgotten: ${hit.x.text}`;
  });

  // ---------------------------------------------------------------- ring my phone / computer
  skill('ring', /^(?:ring|find|locate|ping|beep) (?:my )?(phone|iphone|mobile|computer|pc|laptop|mac)\b|^where(?:'s| is) my (phone|iphone|mobile)\??$|^i can'?t find my (phone|iphone|mobile)$/, m => {
    const target = /phone|iphone|mobile/.test(m[1] || m[2] || m[3]) ? 'phone' : 'computer';
    const here = isHost ? 'computer' : 'phone';
    if (target === here) return H(`I'm right here{hon}, on this ${here}.`);
    A.ringDevice(target);
    return H(`Ringing your ${target}{hon}. It rings if ATLAS is open on it. Tap Dismiss to stop it.`);
  });

  skill('contact-add', /^(?:add|save|create)(?: a)? contact (?:for )?([a-z' ]+?)[,:]? ([+\d][\d ()-]{6,}|\S+@\S+)$|^(?:save|store) ([a-z' ]+?)'?s (?:number|phone|mobile|email)(?: as| is)? ([+\d][\d ()-]{6,}|\S+@\S+)$|^([a-z' ]+?)'?s (?:number|phone number|mobile|email(?: address)?) is ([+\d][\d ()-]{6,}|\S+@\S+)$/, (m) => {
    const nm = cap((m[1] || m[3] || m[5]).trim().replace(/^(my )/, ''));
    const val = (m[2] || m[4] || m[6]).trim();
    const isEmail = val.includes('@');
    store.update('contacts', cs => {
      let c = cs.find(x => x.name.toLowerCase() === nm.toLowerCase());
      if (!c) { c = { id: uid(), name: nm }; cs.push(c); }
      if (isEmail) c.email = val; else c.phone = val.replace(/[^\d+]/g, '');
    });
    return `Saved ${nm}'s ${isEmail ? 'email' : 'number'}.`;
  });
  const findContact = q => {
    q = q.toLowerCase().replace(/^(my |the )/, '').trim();
    return store.d.contacts.find(c => c.name.toLowerCase() === q) || store.d.contacts.find(c => c.name.toLowerCase().startsWith(q) || q.startsWith(c.name.toLowerCase()));
  };
  // ("give" only with "a call / ring / bell": "give me my briefing" isn't a phone call)
  skill('call', /^(?:(?:call|phone|ring|dial|facetime|video call) ([a-z0-9+' ()-]+?)(?: a (?:call|ring|bell))?|give ([a-z0-9+' ()-]+?) a (?:call|ring|bell))(?: (?:on|using) (?:facetime|whatsapp))?$/, (m, ctx) => {
    const target = (m[1] || m[2]).trim();
    if (target.split(/\s+/).length > 4 || /^(me|my|us|it|that|this|the (?:news|weather|time)|back)\b/.test(target)) return null;   // not a person: let the AI read it
    const ft = /facetime|video call/.test(ctx.l);
    const digits = numberize(target).replace(/[^\d+]/g, '');
    const c = digits.length >= 6 ? { name: target, phone: digits } : findContact(target);
    if (!c || !c.phone) return `I don't have a number for ${target}. Say "${target}'s number is" followed by the number.`;
    const url = (ft ? 'facetime:' : 'tel:') + c.phone;
    A.openUrl(url, { label: `${ft ? 'FaceTime' : 'Call'} ${c.name}`, note: c.phone, phoneOnly: true });
    return `${ft ? 'FaceTiming' : 'Calling'} ${c.name}.`;
  });
  skill('text', /^(?:text|message|send (?:a )?(?:text|message) to|sms|whatsapp) ([a-z' ]+?)(?:[,:]| saying| that| to say)? (.+)$/, (m, ctx) => {
    const raw = /^(?:text|message|send (?:a )?(?:text|message) to|sms|whatsapp) ([a-z' ]+?)(?:[,:]| saying| that| to say)? (.+)$/i.exec(ctx.t);
    if (!raw) return null;
    const c = findContact(raw[1]);
    if (!c || !c.phone) return null;   // unknown name: the AI works out who they mean (or asks)
    const body = raw[2].replace(/^(saying|that|to say)\s+/i, '');
    const wa = /whatsapp/.test(ctx.l);
    const url = wa ? `https://wa.me/${c.phone.replace(/^0/, '44').replace(/\D/g, '')}?text=${encodeURIComponent(body)}` : `sms:${c.phone}&body=${encodeURIComponent(body)}`;
    A.openUrl(url, { label: `Send to ${c.name}`, note: `"${body}"`, phoneOnly: !wa });
    return `Here's your message to ${c.name}: "${body}". Tap send to confirm.`;
  });
  skill('email', /^(?:email|e-mail|send an email to) ([a-z' ]+?)(?:[,:]| saying| about| that)? ?(.*)$/, (m, ctx) => {
    const c = findContact(m[1]);
    if (!c?.email) return `I don't have an email address for ${m[1]}.`;
    const body = /(?:saying|about|that|[,:])\s*(.+)$/i.exec(ctx.t)?.[1] || '';
    A.openUrl(`mailto:${c.email}?body=${encodeURIComponent(body)}`, { label: `Email ${c.name}` });
    return `Opening an email to ${c.name}.`;
  });

  // ---------------------------------------------------------------- health
  skill('kcal-query', /\bhow many calories (have i|did i|i'?ve|so far|today|left|remaining|do i have left)|\bcalories (so far|today|left|remaining)\b|what'?s my (calorie|kcal|calories) (total|count|intake)|^(my )?(calorie|kcal|calories) (total|count)|how am i doing (on|with) (my )?(calories|diet|food)|how much have i eaten|have i hit my (calorie )?goal/, () => {
    const t = store.totals(), g = store.d.goals;
    if (!t.count) return H(`Nothing logged yet today{hon}. Your goal is ${g.kcal.toLocaleString('en-GB')} calories.`);
    const left = g.kcal - t.kcal;
    return H(`You've had ${t.kcal.toLocaleString('en-GB')} calories today{hon}, with ${fmtNum(t.protein, 0)} grams of protein. ${left >= 0 ? `That leaves ${left.toLocaleString('en-GB')} of your ${g.kcal.toLocaleString('en-GB')}.` : `That's ${(-left).toLocaleString('en-GB')} over your goal.`}`);
  });
  skill('protein-query', /\bhow much protein\b|\bprotein (today|so far|total|left)\b/, () => {
    const t = store.totals(), g = store.d.goals;
    return `${fmtNum(t.protein, 0)} grams of protein today, out of your ${g.protein} gram goal.`;
  });
  skill('food-log-read', /\bwhat (have i|did i|i'?ve) (eaten|eat|had)( today| so far)?\b|what'?s (in|on) my food (log|diary)|(show|read)( me)? (my )?food (log|diary)|^food (log|diary)$/, () => {
    const items = store.foodToday();
    if (!items.length) return 'Nothing logged today yet.';
    return { text: `Today you've had ${listJoin(items.map(i => i.desc))}. That's ${totalsLine()}.`, card: { type: 'food', items, today: store.totals().kcal } };
  });
  skill('event-undo', ctx => {
    const le = A.lastEvent;
    if (!le || Date.now() - le.t > 30 * 60e3 || !/^(?:undo|remove|delete|cancel|scratch)(?: that| it| that event| that appointment)?$/.test(ctx.l)) return false;
    const lastFood = store.foodToday(dayKey()).at(-1);
    if (lastFood && lastFood.t > le.t) return false;
    return store.d.events.find(e => e.id === le.id) || false;
  }, ev => {
    store.remove('events', ev.id);
    A.lastEvent = null;
    return `Removed ${ev.title} from your calendar.`;
  });
  // plain "undo that": the last thing changed, whatever it was (4.9); food only if food was what we just did
  skill('undo-last', ctx => /^(?:please )?undo(?: that| it| the last (?:one|thing|change))?$/.test(ctx.l) && api.online && !/^(food|kcal|pending:food|water)/.test(ctx.last?.intent || ''), async () => {
    const r = await A.runTool('undo', {}).catch(e => ({ error: e.message }));
    return r?.error || H(`Undone{hon}: ${r.changed_back.join(' and ')} ${r.changed_back.length > 1 ? 'are' : 'is'} back how ${r.changed_back.length > 1 ? 'they were' : 'it was'}.`);
  });
  skill('food-undo', /\b(remove|delete|undo|scratch|take off|cancel) (that|the last (one|food|item|entry|thing)|my last (food|entry|item)|the last thing i (ate|had|logged))\b|^undo( that)?$|^remove (.+) from (my )?(food|calorie) (log|diary)$/, (m, ctx) => {
    const day = dayKey(); const items = store.foodToday(day);
    if (!items.length) return ctx.last?.intent === 'water' ? A.undoWater() : 'There is nothing to remove today.';
    let it = items.at(-1);
    const named = /^remove (.+) from/.exec(ctx.l);
    if (named) { const qw = words(named[1]); it = [...items].reverse().find(x => words(x.desc).some(w => qw.includes(w))) || null; if (!it) return `I couldn't find ${named[1]} in today's log.`; }
    store.update('food', f => { f[day] = (f[day] || []).filter(x => x.id !== it.id); });
    return `Removed ${it.desc}. You're on ${totalsLine()}.`;
  });
  skill('food-clear', /\b(clear|reset|wipe|delete) (today'?s |my |all )?(food|calorie|calories|kcal) (log|diary|count|for today)\b/, () => ({ text: "Clear everything you've logged today?", pending: { kind: 'confirm', run: () => { store.update('food', f => { f[dayKey()] = []; }); return "Today's food log is cleared."; } }, chips: ['Yes', 'No'], expectReply: true }));
  skill('kcal-custom', /^(?:log|add|track|record) (\d+) (?:calories|kcal|cals)(?: (?:for|of) (.+))?$/, (m, ctx) => {
    const k = Number(m[1]);
    const desc = m[2] ? (/(?:for|of) (.+)$/i.exec(ctx.t)?.[1] || m[2]) : 'Custom entry';
    A.logFood([{ desc, kcal: k, protein: 0 }], 'manual');
    return H(`Logged ${k} calories{hon}. You're on ${totalsLine()}.`);
  });
  skill('kcal-lookup', /^(?:how many|what are the|what'?s the) (?:calories|kcal|cals) (?:are |is )?(?:in|does|for|of) (.+?)(?: have| got)?\??$|^calories (?:in|for|of) (.+?)\??$|^how (?:many calories|much protein) (?:is|are) (?:in )?(.+?)\??$|^nutrition (?:for|of|in) (.+)$/, async (m, ctx) => {
    const what = (m[1] || m[2] || m[3] || m[4]).replace(/^(a|an|one) /, 'a ');
    const r = parseFoods(what);
    if (r.items.length && !r.items.some(i => i.uncertain) && !r.unknown.length) {
      const tot = r.items.reduce((s, i) => s + i.kcal, 0), prot = r.items.reduce((s, i) => s + i.protein, 0);
      return { text: `${cap(listJoin(r.items.map(i => i.desc)))} ${r.items.length > 1 || /s$/.test(r.items[0].desc) && !/(glass|bass)$/.test(r.items[0].desc) ? 'have' : 'has'} about ${tot} calories and ${fmtNum(prot, 0)} grams of protein. Shall I log it?`, card: { type: 'food', items: r.items, pending: true, estimate: true }, pending: { kind: 'food', items: r.items }, chips: ['Log it', 'No'], expectReply: true };
    }
    const est = await A.estimateFood(what);
    if (!est) return `I don't have ${what} in my food table, and the AI on your computer isn't available to estimate it.`;
    return { text: `${cap(listJoin(est.map(i => i.desc)))}: about ${est.reduce((s, i) => s + i.kcal, 0)} calories. Shall I log it?`, card: { type: 'food', items: est, pending: true, estimate: true }, pending: { kind: 'food', items: est }, chips: ['Log it', 'No'], expectReply: true };
  });
  skill('water', /\b(?:i (?:just )?(?:drank|had|finished)|log|add|track|record|drunk|drinking)\b.*\bwater\b|^(?:a |another )?(?:glass|bottle|cup|pint) of water$|^water$|\bhow much water\b|\bwater (today|so far|intake)\b/, (m, ctx) => {
    const l = numL(ctx);
    if (/how much water|water (today|so far|intake)/.test(l)) return `You've had ${store.waterToday()} of ${store.d.goals.water} glasses of water today.`;
    let glasses = 1, x;
    if ((x = /(\d+(?:\.\d+)?)\s*(ml|millilitres?|milliliters?)/.exec(l))) glasses = Number(x[1]) / 250;
    else if ((x = /(\d+(?:\.\d+)?)\s*(l|litres?|liters?)\b/.exec(l))) glasses = Number(x[1]) * 4;
    else if ((x = /(\d+)\s*(glass|glasses|cups?)/.exec(l))) glasses = Number(x[1]);
    else if ((x = /(\d+|a|an|another)?\s*(bottles?)/.exec(l))) glasses = (x[1] && /\d/.test(x[1]) ? Number(x[1]) : 1) * 2;
    else if (/pint/.test(l)) glasses = 2.3;
    glasses = Math.max(0.5, Math.round(glasses * 2) / 2);
    A.addWater(glasses);
    const w = store.waterToday(), g = store.d.goals.water;
    return H(`Logged ${glasses === 1 ? 'a glass' : fmtNum(glasses, 1) + ' glasses'} of water. That's ${fmtNum(w, 1)} of ${g} today{hon}${w >= g ? '. Goal reached' : ''}.`);
  });
  skill('weight', /^(?:log|record|add|track|save) (?:my )?weight(?: as| of| at)?\s+(.+)$|^(?:my weight is|i weigh|i weighed|weighed in at|my weight today is)\s+(.+)$/, (m, ctx) => {
    const l = numberize(m[1] || m[2], { loneOne: true });
    let kg = null, x;
    if ((x = /(\d+(?:\.\d+)?)\s*(?:stone|st)\s*(?:and\s*)?(\d+(?:\.\d+)?)?/.exec(l))) kg = Number(x[1]) * 6.35029 + Number(x[2] || 0) * 0.453592;
    else if ((x = /(\d+(?:\.\d+)?)\s*(?:lbs?|pounds)/.exec(l))) kg = Number(x[1]) * 0.453592;
    else if ((x = /(\d+(?:\.\d+)?)\s*(?:kg|kilos?|kilograms?)?/.exec(l))) kg = Number(x[1]) * (P().units === 'us' && Number(x[1]) > 140 ? 0.453592 : 1);
    if (!kg || kg < 20 || kg > 400) return "I didn't catch that weight. Try \"log my weight 78 kilos\".";
    kg = Math.round(kg * 10) / 10;
    store.update('weight', w => { const d = dayKey(); const i = w.findIndex(e => e.d === d); if (i >= 0) w[i].kg = kg; else w.push({ d, kg }); w.sort((a, b) => a.d.localeCompare(b.d)); if (w.length > 400) w.splice(0, w.length - 400); });
    const prev = store.d.weight.filter(e => e.d < dayKey()).at(-1);
    return `Logged ${kgText(kg)}${prev ? `. That's ${kg - prev.kg === 0 ? 'the same as' : fmtNum(Math.abs(kg - prev.kg), 1) + ' kilos ' + (kg < prev.kg ? 'down from' : 'up from')} last time` : ''}.`;
  });
  skill('weight-query', /\bwhat'?s my weight\b|\bmy weight (trend|progress|history)\b|how much (weight )?have i (lost|gained)|^weight\??$/, () => {
    const w = store.d.weight; if (!w.length) return 'No weight logged yet. Say "log my weight" followed by the number.';
    const last = w.at(-1), first = w[0];
    return `Your latest weight is ${kgText(last.kg)}${w.length > 1 ? `, ${last.kg <= first.kg ? 'down' : 'up'} ${fmtNum(Math.abs(last.kg - first.kg), 1)} kilos since ${new Date(first.d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : ''}.`;
  });
  skill('food-log', ctx => {
    const l = ctx.l;
    if (!/^(?:i (?:just |'ve |have |also )?(?:ate|had|eaten|drank|drunk|finished|consumed|snacked on|munched|grabbed)|i'?m (?:eating|having|drinking)|(?:log|add|track|record)(?: that i (?:ate|had))?|for (?:breakfast|lunch|dinner|tea) i had|just (?:ate|had))\b/.test(l)) return false;
    if (/\b(reminder|alarm|timer|note|list|contact|countdown|weight|water)\b/.test(l)) return false;
    const r = parseFoods(l);
    const mealWord = /\b(breakfast|lunch|dinner|tea|supper|snack|dessert|pudding|calories|kcal)\b/.test(l);
    if (!r.items.length && !(mealWord && r.unknown.length)) return false;
    if (/\b(i had (a|an) (great|good|bad|long|lovely|nice|rough|busy|tough|amazing|hard|weird|crazy) (day|time|night|week|morning|chat|idea|dream|meeting))\b/.test(l)) return false;
    return r;
  }, async (r, ctx) => {
    let items = r.items, estimated = false;
    if (r.unknown.length || r.items.some(i => i.uncertain)) {
      const est = api.aiReady ? await A.estimateFood(cleanFood(ctx.l)) : null;
      if (est) { items = est; estimated = true; }
      if (!items.length) return { text: `I don't know the calories for ${r.unknown.join(' and ')}. How many calories was it?`, pending: { kind: 'kcal-for', desc: r.unknown.join(', ') }, expectReply: true };
    }
    A.logFood(items, 'voice');
    const tot = items.reduce((s, i) => s + i.kcal, 0);
    return {
      text: H(`Logged ${listJoin(items.map(i => i.desc))}, about ${tot.toLocaleString('en-GB')} calories. You're on ${totalsLine()} today{hon}.`),
      say: H(`Logged. That's about ${tot.toLocaleString('en-GB')} calories, which brings you to ${store.totals().kcal.toLocaleString('en-GB')} today{hon}.`),
      card: { type: 'food', items, today: store.totals().kcal, estimate: estimated },
      chips: ['Undo that', 'How many calories today?'],
    };
  });
  function cleanFood(l) { return l.replace(/^(i (just |'ve |have )?(ate|had|eaten|drank|drunk)|log|add|track)\s+/, ''); }

  // ---------------------------------------------------------------- vision
  skill('scan-food', /\b(scan|count|check|log|identify|analy[sz]e)\b.*\b(food|meal|plate|snack|this|that|it|calories)\b|\bhow many (calories|kcal) (is|are|in) (this|that|these|it)\b|\bwhat('?s| is) (this|that) (food|meal|dish)\b|\bcalories (in|of) (this|that)\b|^is this healthy\??$|\bwhat am i eating\b|\blook at (my|this) (food|plate|meal|dinner|lunch|breakfast|snack)\b|\bcount (my|the|these) calories\b/, () => A.vision('food'));
  skill('fridge-chef', /\b(fridge|cupboard|pantry)\b.*\b(cook|recipe|make|dinner|tea|lunch|eat)\b|\b(cook|make|recipe|dinner|tea|eat)\b.*\b(fridge|cupboard|pantry)\b|\bwhat (can|could|should) (i|we) (cook|make) with (this|these|what i'?ve got|what'?s here)\b|\bfridge chef\b/, (m, ctx) => A.vision('cook', ctx.t));
  skill('look', /\bwhat (am i|is this i'?m) (holding|showing you|showing)\b|\bwhat'?s in my hand\b|\bwhat('?s| is) (this|that)( thing)?\??$|\bwhat do you see\b|\bwhat can you see\b|\blook at (this|me|that)\b|\bdescribe (what you see|this|my surroundings|the room)\b|\bwhat am i wearing\b|\bcan you see (me|this)\b|\bidentify (this|that)\b|\bwhat colou?r is (this|that)\b/, (m, ctx) => A.vision('look', ctx.t));
  skill('read', /\bread (this|that|the text|what it says)\b|\bwhat does (this|that|it) say\b|\btranslate (this|that) (sign|text|menu)\b/, (m, ctx) => A.vision('read', ctx.t));
  skill('screen', /\b(what'?s|what is|describe|look at|read|summari[sz]e|check)\b.*\b(on )?(my|the) (screen|monitor|display|desktop)\b|\bwhat am i looking at\b/, (m, ctx) => A.screenVision(ctx.t));
  skill('screenshot', /\b(take|grab|capture|save) (a )?screen ?(shot|grab|capture)\b|^screen ?shot$/, async () => {
    const r = await A.pc('screenshot').catch(e => ({ ok: false, message: e.message }));
    return r?.ok ? `Screenshot saved to your Pictures, in the ATLAS folder.` : r?.message || "I couldn't take a screenshot.";
  });
  skill('camera', /^(?:open|start|show|turn on)?\s*(?:the |my )?camera$/, () => { A.openCamera('look'); return { text: 'Camera on. Ask me what you\'re holding, or say "count calories".', silent: false }; });

  // ---------------------------------------------------------------- computer control
  const pcSay = async (action, arg, okText, confirm) => {
    if (!api.online) return "I can't reach your computer right now.";
    const r = await A.pc(action, arg, confirm).catch(e => ({ ok: false, message: e.message }));
    if (r?.ok) return okText;
    if (r?.message === 'needs_confirm') return null;
    return r?.message && r.message !== 'unknown_app' ? r.message : "That didn't work on your computer.";
  };
  const DEV = '(?:my |the |this )?(?:computer|pc|laptop|mac|desktop|workstation|machine)';
  skill('pc-lock', new RegExp(`\\block (?:${DEV}|(?:my |the )?screen|it|up)\\b`), () => pcSay('lock', '', H('Locking your computer{hon}.')));
  skill('pc-power', new RegExp(`\\b(shut ?down|turn off|power (?:off|down)|switch off|restart|reboot|sleep|hibernate)\\s+${DEV}\\b|\\b(?:put|send) ${DEV} to sleep\\b`), (m, ctx) => {
    const act = /restart|reboot/.test(ctx.l) ? 'restart' : /sleep|hibernate/.test(ctx.l) ? 'sleep' : 'shutdown';
    const words2 = { restart: 'restart', sleep: 'put to sleep', shutdown: 'shut down' }[act];
    return { text: H(`Are you sure you want me to ${words2} your computer{hon}?`), chips: ['Yes', 'No'], expectReply: true,
      pending: { kind: 'confirm', run: async () => (await pcSay(act, '', act === 'shutdown' ? `Shutting down${A.os === 'Windows' ? ' in about 10 seconds. Say "cancel shutdown" to stop it' : ''}.` : act === 'restart' ? 'Restarting your computer.' : 'Goodnight, computer.', true)) } };
  });
  skill('pc-cancel-shutdown', /\b(cancel|abort|stop) (the )?(shut ?down|restart)\b/, () => pcSay('cancel_shutdown', '', 'Shutdown cancelled.'));
  skill('volume', /\b(?:turn|crank|pump|put) (?:it|the volume|the sound|the music|volume) (up|down)\b|\bvolume (up|down)\b|^(louder|quieter|softer|lower the volume|raise the volume)$|\b(mute|unmute) (?:the )?(computer|pc|laptop|sound|volume|audio|speakers?)\b|\bset (?:the )?volume (?:to |at )?(\d+)|\bvolume (?:to |at )?(\d+)/, (m, ctx) => {
    const l = numL(ctx);
    const n = /volume (?:to |at )?(\d+)/.exec(l);
    if (n) return pcSay('set_volume', n[1], `Volume set to ${n[1]} percent.`);
    if (/mute/.test(l)) return pcSay('mute', '', /unmute/.test(l) ? 'Sound back on.' : 'Muted.');
    return /up|louder|raise/.test(l) ? pcSay('volume_up', '', 'Volume up.') : pcSay('volume_down', '', 'Volume down.');
  });
  skill('media', /^(?:(pause|play|resume|stop)(?: the)? (?:music|song|track|video|playback|spotify|it)|(next|skip|previous|last)(?: the)? (?:song|track|one)?|skip( this)?( song| track)?|play pause|pause|resume)$/, (m, ctx) => {
    const l = ctx.l;
    const act = /next|skip/.test(l) ? 'media_next' : /previous|last/.test(l) ? 'media_prev' : 'media_playpause';
    return pcSay(act, '', act === 'media_next' ? 'Next track.' : act === 'media_prev' ? 'Previous track.' : /pause|stop/.test(l) ? 'Paused.' : 'Playing.');
  });
  skill('buses', /^(?:next |when'?s the next )?bus(?:es)?(?: times)?(?: near (?:me|home))?\??$|^(?:when is|what time is) the next bus\??$|^next buses$/, async () => {
    if (!api.online) return "I can't reach TfL without your PC.";
    const r = await A.runTool('transport', { what: 'buses' }).catch(() => null);
    const b = r?.next_buses || [];
    if (!b.length) return r?.error ? "TfL isn't answering right now." : 'No buses due near home right now.';
    return H(`Next: the ${b[0].route} to ${b[0].to}${b[0].minutes ? ` in ${b[0].minutes} minute${b[0].minutes === 1 ? '' : 's'}` : ', due now'}${b[1] ? `, then the ${b[1].route} in ${b[1].minutes}` : ''}{hon}.`);
  });
  skill('linestatus', /^(?:line|tube|train|tfl|rail) status\??$|^(?:are|how are) the (?:trains|tubes|lines)(?: running| doing)?\??$|^any (?:train|tube|rail) (?:problems|delays|disruption)\??$/, async () => {
    if (!api.online) return "I can't reach TfL without your PC.";
    const r = await A.runTool('transport', { what: 'status' }).catch(() => null);
    if (!r) return "TfL isn't answering right now.";
    return r.all_good ? H(`Good service on every line, and Southeastern is ${String(r.southeastern || 'running').toLowerCase()}{hon}.`)
      : `Problems on ${r.problems.slice(0, 3).map(p => `the ${p.line} (${p.status.toLowerCase()})`).join(', ')}. Southeastern: ${String(r.southeastern || 'unknown').toLowerCase()}.`;
  });
  skill('diagnostic', /\b(run|do|start)( a| the)? (full |quick )?(self[- ]?)?diagnostics?\b|^(self[- ]?)?diagnostics?$|\bsystems? check\b|\bwhat(?:'s| is)(?: not|n't)? (?:working|broken)$|\bcheck (your ?self|yourself|everything)\b|\bare you (ok|okay|working properly)\b/, () => A.diagnostics(true));
  skill('pc-status', /\b(system|computer|pc|laptop|cpu|processor|memory|ram|disk|storage) (status|usage|report|load|stats|space|health)\b|how('?s| is) (my|the) (computer|pc|laptop|system)( doing)?\b|\bstatus report\b|how much (disk|storage) space/, async () => {
    const lines = [];
    const ai = api.info?.ai;
    lines.push(api.aiReady ? `AI brain online with ${ai.model}` : api.online ? 'AI brain offline' : "Can't reach the computer");
    if (api.online) {
      const s = await A.pcStats().catch(() => null);
      if (s?.cpu != null) lines.push(`CPU at ${Math.round(s.cpu)} percent, memory at ${Math.round(s.ram)} percent`);
      if (s?.disk_free_gb != null) lines.push(`${Math.round(s.disk_free_gb)} gigabytes of disk free`);
      if (s?.battery != null) lines.push(`battery at ${s.battery} percent${s.plugged ? ' and charging' : ''}`);
    }
    return { text: H(`All systems report{hon}: ${lines.join('; ')}.`), card: null };
  });
  skill('battery', /\b(battery|charge) (level|status|life|percentage)\b|\bhow much (battery|charge)\b|\bwhat'?s my battery\b|^battery\??$/, async () => {
    const b = A.battery();
    if (b) return `This device is at ${b.level} percent${b.charging ? ' and charging' : ''}.`;
    if (api.online) { const s = await A.pcStats().catch(() => null); if (s?.battery != null) return `Your computer is at ${s.battery} percent${s.plugged ? ' and plugged in' : ''}.`; }
    return "This device doesn't share its battery level with web apps. Your status bar has it.";
  });
  skill('folder', /^(?:open|show)(?: my| the)? (downloads|documents|pictures|photos|desktop|music|videos|movies|home)(?: folder)?(?: on (?:my |the )?(?:computer|pc|laptop|mac))?$/, m => pcSay('open_folder', m[1], `Opening ${m[1]}.`));

  // ---------------------------------------------------------------- open, search, play, maps, shortcuts

  // ---------------------------------------------------------------- drive mode
  const cleanDest = s => (s || '').replace(/\b(now|right now|in a bit|shortly|soon|later|real quick|quickly)\b/g, '').replace(/[.?!]+$/, '').replace(/\s+/g, ' ').trim();
  skill('drive-start', /^(?:start |turn on |enable |begin )?(?:drive|driving|car|journey|road ?trip) mode$|^(?:start|begin) (?:a |my |the )?(?:journey|drive|trip)(?: to (?:the )?(.+))?$|^(?:i'?m|we'?re|i am|we are) (?:heading|driving|setting off|on (?:my|our) way|off|leaving|going out)(?: out| off| now)?(?: (?:to|for|towards) (?:the )?(.+?))?$/, async (m, ctx) => {
    const raw = /(?:to|for|towards) ((?:the )?.+?)$/i.exec(ctx.t)?.[1];
    const dest = cleanDest(m[1] || m[2] ? raw || m[1] || m[2] : '');
    if (isHost && !/iPhone|iPad|Android/.test(navigator.userAgent)) return { text: H(`Drive safe{hon}.${dest ? ` For drive mode on the way to ${dest}, open ATLAS on your phone.` : ''}`), chips: ['Ring my phone'] };
    const r = await A.drive.start(dest);
    if (!r.ok) return H(`Drive safe{hon}. ${r.reason}`);
    return H(`Drive safe{hon}. I'll keep an eye on the journey${dest ? ' to ' + dest : ''}. Keep me open on screen and just talk to me.`);
  });
  skill('drive-stop', /^(?:end|stop|turn off|exit|cancel|disable|finish) (?:the )?(?:drive|driving|car|journey|road ?trip) mode$|^(?:i'?ve|we'?ve|i have|we have) (?:arrived|made it|got here)$|^(?:we'?re|i'?m) (?:here|home)$|^arrived$/, (m, ctx) => {
    if (!A.drive.on) return /home/.test(ctx.l) ? null : (/mode$/.test(ctx.l) ? 'Drive mode is already off.' : null);
    A.drive.stop();
    return H(/home/.test(ctx.l) ? 'Drive mode off. Welcome home{hon}.' : /mode$/.test(ctx.l) ? 'Drive mode off{hon}.' : 'Drive mode off. Glad you made it{hon}.');
  });
  skill('drive-far', /^how far (?:away )?(?:is it|am i|are we)?\s*(?:from |to )?(?:the )?(.+?)?\??$|^are we (?:nearly |almost )?there(?: yet)?\??$|^how (?:long|far) (?:until|till|to go|left|is left)(?: (?:until|till) we (?:get there|arrive))?\??$/, async (m, ctx) => {
    const d = A.drive;
    const named = (m[1] || '').replace(/^(?:away|it|we|there|home)$/, '').trim();
    if (d.on && d.dest?.lat != null && (!named || (d.dest.name || '').toLowerCase().includes(named))) return d.sayDistance();
    if (!named) return d.on ? "I don't have a location for where you're heading." : null;
    if (!api.online || /\b(moon|sun|mars|venus|mercury|jupiter|saturn|uranus|neptune|pluto|planet|stars?|galaxy|universe|space|iss|space station|horizon)\b/.test(named)) return null;
    const here = await A.location({ ask: true });
    if (here.lat == null) return null;
    const p = await api.get(`/api/place?q=${encodeURIComponent(named)}&lat=${here.lat}&lon=${here.lon}`).catch(() => null);
    if (!p || p.error) return api.aiReady ? null : `I couldn't find ${named} nearby.`;
    return `${cap(p.name)} is ${d.fmtDist(distKm(here.lat, here.lon, p.lat, p.lon))} away as the crow flies.`;
  });

  skill('open', /^(?:open|launch|start|run|load|go to|bring up|fire up|show me)\s+(?:up\s+)?(.+?)(?:\s+on\s+(?:my |the )?(computer|pc|laptop|mac|phone|iphone))?$/, async (m, ctx) => {
    let target = m[1].replace(/^(the|my)\s+/, '').replace(/\s+(app|application|website|site|page)$/, '').trim();
    const where = m[2] ? (/phone/.test(m[2]) ? 'phone' : 'pc') : null;
    if (/^(settings|preferences)$/.test(target) && where !== 'pc') { A.openSettings(); return { text: 'Opening settings.', silent: true }; }
    if (/^camera$/.test(target) && where !== 'pc') { A.openCamera('look'); return 'Camera on.'; }
    const site = SITES[target] || SITES[target.replace(/\.(com|co\.uk|org|net|tv)$/, '')];
    const urlLike = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(target);
    if ((where === 'pc' || (isHost && where !== 'phone')) && PC_APP_WORDS.test(target) && !site) {
      const r = await A.pc('open_app', target).catch(e => ({ ok: false, message: e.message }));
      if (r?.ok) return H(`Opening ${target}{hon}.`);
      return r?.message === 'unknown_app' ? `I don't know how to open ${target} on this computer. You can add it in Settings, under computer apps.` : (r?.message || `I couldn't open ${target}.`);
    }
    if (where === 'pc' && (site || urlLike)) { const r = await A.pc('open_url', site || 'https://' + target).catch(() => null); return r?.ok ? `Opened ${target} on your computer.` : "I couldn't reach your computer."; }
    if (where === 'pc') { const r = await A.pc('open_app', target).catch(() => null); return r?.ok ? `Opening ${target} on your computer.` : `I don't know how to open ${target} on your computer.`; }
    if (site || urlLike) { A.openUrl(site || 'https://' + target, { label: `Open ${target}` }); return H(`Opening ${target}{hon}.`); }
    if (!isHost && PHONE_APPS[target]) { A.openUrl(PHONE_APPS[target], { label: `Open ${target}` }); return `Opening ${target}.`; }
    if (isHost) { const r = await A.pc('open_app', target).catch(() => null); if (r?.ok) return `Opening ${target}.`; }
    return null;
  });
  skill('search', /^(?:search|google|bing|look up|search the web|search online|search for|find me|find)\s+(?:for\s+|up\s+)?(.+?)(?:\s+on\s+(youtube|amazon|ebay|reddit|wikipedia|google|spotify|maps))?$|^(?:search )?(youtube|amazon|ebay|reddit|spotify) for (.+)$/, (m, ctx) => {
    const qtext = (m[1] || m[4]).replace(/^(for|up)\s+/, '');
    const where = m[2] || m[3] || 'google';
    if (where === 'google' && /^(a |an |the )?(recipe|restaurant|cafe|pub|shop|petrol station|pharmacy|chemist|supermarket|cinema|gym)s?\b.*\bnear\b/.test(qtext)) return null;
    const urls = { google: 'https://www.google.com/search?q=', youtube: 'https://www.youtube.com/results?search_query=', amazon: 'https://www.amazon.co.uk/s?k=', ebay: 'https://www.ebay.co.uk/sch/i.html?_nkw=', reddit: 'https://www.reddit.com/search/?q=', wikipedia: 'https://en.wikipedia.org/w/index.php?search=', spotify: 'https://open.spotify.com/search/', maps: 'https://www.google.com/maps/search/' };
    A.openUrl(urls[where] + encodeURIComponent(qtext), { label: `Search ${where === 'google' ? 'the web' : cap(where)}` });
    return `Searching ${where === 'google' ? 'the web' : cap(where)} for ${qtext}.`;
  });
  skill('play', /^play (?!a game|rock|a joke|the game|some games|games\b|with\b)(.+?)(?: on (spotify|youtube|youtube music|apple music))?$/, async (m, ctx) => {
    const q = m[1].replace(/^(some|me|the song|the track|the album)\s+/, '');
    const svc = (m[2] || store.d.profile.music || 'youtube').replace(/_/g, ' '), apple = /apple/.test(svc);
    if (api.online) {
      const onPhone = !isHost && (apple ? !/\bon (my |the )?(pc|computer)\b/.test(ctx.l) : /\b(on|to) (my |the )?phone\b/.test(ctx.l));
      const r = await A.runTool('play_music', { query: q.replace(/\s+on (my |the )?(phone|pc|computer)$/, ''), service: svc.replace(' ', '_'), where: onPhone ? 'phone' : 'computer' }).catch(() => null);
      if (r && r.playing) return H(`Playing ${r.playing}{hon}.`);
      if (r && r.opened_in_apple_music) return H(`${r.opened_in_apple_music}, on Apple Music. Press play if it doesn't start{hon}.`);
      if (r && r.opened_on_phone) return H(`Opening ${r.opened_on_phone} in Apple Music{hon}.`);
      if (r && r.opened_in_spotify) return H(`Opening ${r.opened_in_spotify} in Spotify{hon}.`);
      if (r && r.error) return r.error;
    }
    const url = /spotify/.test(svc) ? 'https://open.spotify.com/search/' + encodeURIComponent(q) : /apple/.test(svc) ? 'https://music.apple.com/gb/search?term=' + encodeURIComponent(q) : /youtube music/.test(svc) ? 'https://music.youtube.com/search?q=' + encodeURIComponent(q) : 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
    A.openUrl(url, { label: `Play ${q}` });
    return H(`Finding ${q} on ${/spotify/.test(svc) ? 'Spotify' : /apple/.test(svc) ? 'Apple Music' : 'YouTube'}{hon}.`);
  });
  skill('maps', /^(?:(?:get |give me )?directions|navigate|take me|get me|route|drive|walk|how do i get|how (?:long|far) (?:is it|does it take) to get) (?:to|home)?\s*(.*)$|^(?:find |where'?s )?(?:the )?(?:nearest|closest) (.+)$|^(.+?) near (?:me|here)$/, (m) => {
    const dest = (m[1] || '').trim(), near = (m[2] || m[3] || '').trim();
    const apple = /iPhone|iPad|Mac/.test(navigator.userAgent);
    if (near) { A.openUrl(apple ? `https://maps.apple.com/?q=${encodeURIComponent(near)}` : `https://www.google.com/maps/search/${encodeURIComponent(near)}+near+me`, { label: `Find ${near}` }); return `Here are ${near.replace(/s?$/, 's')} near you.`; }
    if (!dest) return 'Where would you like to go?';
    A.openUrl(apple ? `https://maps.apple.com/?daddr=${encodeURIComponent(dest)}` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`, { label: `Directions to ${dest}` });
    return `Getting directions to ${dest}.`;
  });
  skill('shortcut', /^run (?:the |my )?(?:shortcut )?(.+?)(?: shortcut)$|^run shortcut (.+)$|^(?:start|trigger) (?:the |my )?shortcut (.+)$/, m => {
    const nm = (m[1] || m[2] || m[3]).trim();
    A.openUrl(`shortcuts://run-shortcut?name=${encodeURIComponent(nm)}`, { label: `Run ${nm}`, phoneOnly: true });
    return `Running your ${nm} shortcut.`;
  });
  skill('torch', /\b(turn on |switch on |open )?(the )?(torch|flashlight|flash ?light)\b( on)?|^(light|lights) (on|up)$/, () => {
    A.torch(true);
    return { text: 'Screen light on. Tap the screen to turn it off. For the real torch, use Control Centre or ask Siri.', say: 'Screen light on. Tap to turn it off.' };
  });
  skill('translate', /^(?:translate|how (?:do|would|can) (?:you|i) say|what'?s|what is) (.+?) (?:in|into|to) (french|spanish|german|italian|portuguese|dutch|polish|russian|japanese|chinese|mandarin|korean|arabic|hindi|turkish|greek|swedish|norwegian|danish|irish|welsh|latin|english)\??$/, async (m, ctx) => {
    const phrase = /(?:translate|say|what'?s|what is) (.+?) (?:in|into|to) \w+\??$/i.exec(ctx.t)?.[1]?.replace(/^["']|["']$/g, '') || m[1];
    if (!api.aiReady) { A.openUrl(`https://translate.google.com/?sl=auto&tl=auto&text=${encodeURIComponent(phrase)}`, { label: 'Open Google Translate' }); return "My language core is offline, so I've opened Google Translate."; }
    const out = await A.askOnce(`Translate into ${m[2]}: "${phrase}". Reply with only the translation, then a simple pronunciation guide in brackets.`);
    return out || "I couldn't translate that.";
  });

  // ---------------------------------------------------------------- information
  skill('briefing', /^(brief me|briefing|(my |the |a )?(daily |morning |evening )?briefing|give me (my |a |the )?(daily )?(briefing|rundown|summary|update)|what'?s (my day( looking like)?|the plan( today)?|on today|on my agenda)|catch me up|sitrep|status update|update me|what did i miss)\??$/, () => A.briefing());
  skill('weather', /\b(weather|forecast|temperature|how (hot|cold|warm|chilly) (is it|will it be)|is it (going to |gonna )?(rain|snow|be (hot|cold|sunny|windy|nice|warm))|will it (rain|snow|be (sunny|nice|warm|cold))|do i need (an? )?(umbrella|coat|jacket|sunscreen|sun cream|brolly)|(raining|snowing|sunny|windy|cold|warm) (outside|today|tomorrow|out)|uv index|humid(ity)?|sunrise|sunset|what time (does|is) the sun (rise|set|come up|go down)|chance of rain)\b/, (m, ctx) => A.weatherReply(ctx.l));
  skill('news', /\b(news|headlines|what'?s happening (in the world|today)|what'?s going on (in the world|today)|current events|top stories)\b/, () => A.newsReply());
  skill('define', /^(?:define|definition of|what does (.+?) mean|what'?s the meaning of|meaning of|what is the meaning of|synonyms? (?:for|of))\s*(.*)$/, async (m, ctx) => {
    const word = (m[1] || m[2] || '').replace(/^(the word |a |an )/, '').replace(/["'?.]/g, '').trim();
    if (!word) return 'Which word?';
    if (!api.online) return "I need your computer's connection to look that up.";
    const d = await api.get('/api/define?word=' + encodeURIComponent(word)).catch(() => null);
    if (!d || d.error) return api.aiReady ? null : `I couldn't find a definition for ${word}.`;
    const first = d.meanings[0];
    if (/synonym/.test(ctx.l)) { const syn = d.meanings.flatMap(x => x.synonyms).slice(0, 6); return syn.length ? `Synonyms for ${word}: ${listJoin(syn)}.` : `I don't have synonyms for ${word}.`; }
    return { text: `${cap(d.word)}${first?.pos ? ', ' + first.pos : ''}: ${first?.defs[0] || ''}`, card: { type: 'list', title: `${d.word} ${d.phonetic || ''}`, items: d.meanings.flatMap(x => x.defs.map(df => `${x.pos}: ${df}`)) } };
  });
  skill('spell', /^(?:how (?:do (?:you|i)|to) spell|spell(?: the word)?|spelling of)\s+(.+?)\??$/, m => {
    const w = m[1].replace(/^(the word )/, '').trim();
    return { text: `${w}: ${w.toUpperCase().split('').filter(c => /[A-Z]/.test(c)).join('-')}`, say: `${w}. ${w.toUpperCase().split('').filter(c => /[A-Z]/.test(c)).join(', ')}.` };
  });
  skill('tip', /\b(\d+(?:\.\d+)?)\s*(?:%|percent) tip (?:on|for) (?:£|\$|€)?(\d+(?:\.\d+)?)|\btip (?:on|for) (?:£|\$|€)?(\d+(?:\.\d+)?)(?: at (\d+(?:\.\d+)?)\s*(?:%|percent))?|\bsplit (?:£|\$|€)?(\d+(?:\.\d+)?)(?: pounds| quid| dollars| euros)? (?:between|among|by|with|across|into) (\d+)/, (m, ctx) => {
    const l = numL(ctx);
    const sp = /split (?:£|\$|€)?(\d+(?:\.\d+)?)(?: pounds| quid| dollars| euros)? (?:between|among|by|with|across|into) (\d+)/.exec(l);
    if (sp) return `That's ${money(Number(sp[1]) / Number(sp[2]))} each.`;
    const a = /(\d+(?:\.\d+)?)\s*(?:%|percent) tip (?:on|for) (?:£|\$|€)?(\d+(?:\.\d+)?)/.exec(l);
    const b = /tip (?:on|for) (?:£|\$|€)?(\d+(?:\.\d+)?)(?: at (\d+(?:\.\d+)?)\s*(?:%|percent))?/.exec(l);
    const pct = a ? Number(a[1]) : Number(b[2] || 12.5), bill = a ? Number(a[2]) : Number(b[1]);
    const tip = bill * pct / 100;
    return `A ${fmtNum(pct, 1)} percent tip on ${money(bill)} is ${money(tip)}, making ${money(bill + tip)} in total.`;
  });
  skill('currency', ctx => parseCurrency(ctx.l), async r => {
    if (!r.from || !r.to) return null;
    if (!api.online) return "I need your computer's connection for exchange rates.";
    const d = await api.get(`/api/fx?from=${r.from}&to=${r.to}&amount=${r.amount}`).catch(() => null);
    if (!d || d.error) return "I couldn't get exchange rates right now.";
    return `${fmtNum(r.amount, 2)} ${CUR_NAME[r.from] || r.from.toUpperCase()} is ${money(d.result)} ${CUR_NAME[r.to] || r.to.toUpperCase()}${d.date ? ', at the latest rate' : ''}.`;
  });
  skill('units-convert', ctx => convertUnits(ctx.l), r => r.text);
  skill('calc', ctx => calc(ctx.l), r => {
    const v = r.value;
    const nice = !isFinite(v) ? (v > 0 ? 'infinity' : 'negative infinity') : Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(4) : fmtNum(v, 6);
    return { text: `${nice}`, say: `That's ${nice.replace(/,/g, '')}.` };
  });
  skill('location', /^(where am i|what'?s my (current )?location|what is my location|my location|what (city|town|country) am i in|where are we)\??$/, async () => {
    const loc = await A.whereAmI().catch(() => null);
    return loc ? `You're in ${loc}.` : "I can't get your location here. You can set your home city in Settings.";
  });
  skill('ip', /\bwhat'?s my ip( address)?\b|^my ip\??$/, () => api.info?.ips?.length ? `Your computer's local address is ${api.info.ips[0]}.` : "I don't know this device's address.");
  skill('wiki', /^(?:who (?:is|was|are|were)|what (?:is|was|are|were)(?: an?| the)?|tell me (?:about|everything about|more about)|wiki(?:pedia)?|look up|search wikipedia for)\s+(.+?)\??$/, async (m, ctx) => {
    const qtext = m[1].replace(/^(the|a|an)\s+/, '').trim();
    if (/^(it|that|this|he|she|they|you|i|me|my .+|your .+|the time|the date|the weather|up|happening|going on)$/.test(qtext) || qtext.split(' ').length > 7) return null;
    const proper = /^(who)/.test(ctx.l) || /[A-Z]/.test(ctx.t.replace(/^\w/, '').replace(/\bI\b/g, ''));
    if (api.aiReady && !proper) return null; // concepts go to the AI first
    if (!api.online) return null;
    const w = await api.get('/api/wiki?q=' + encodeURIComponent(qtext)).catch(() => null);
    if (!w || w.error || !w.extract || w.type === 'disambiguation') return null;
    const sentences = w.extract.match(/[^.!?]+[.!?]+/g) || [w.extract];
    const short = sentences.slice(0, 2).join(' ').trim();
    return { text: short, card: { type: 'wiki', title: w.title, extract: w.extract, url: w.url } };
  });
  skill('recall', ctx => {
    const m = /^(?:where|what|when|who|which|how|do you know|remind me)(?:'s| is| are| was| were|'re| did| do)? (?:i |my |the |our )?(.+?)\??$/.exec(ctx.l);
    if (!m || !store.d.memory.length) return false;
    const qw = words(m[1]).filter(w => !/^(put|left|park|parked|leave|keep|kept|store|stored|is|are|code|number)$/.test(w) || words(m[1]).length < 2);
    if (!qw.length) return false;
    let best = null, score = 0;
    for (const mem of store.d.memory) { const mw = words(mem.text); const s = qw.filter(w => mw.some(x => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length; if (s > score) { score = s; best = mem; } }
    return score >= Math.min(2, qw.length) ? best : false;
  }, mem => {
    const t = mem.text.replace(/\bmy\b/gi, 'your').replace(/\bI am\b/gi, 'you are').replace(/\bI'm\b/gi, "you're").replace(/\bI\b/g, 'you').replace(/\bme\b/gi, 'you');
    return `You told me: ${t.replace(/[.]$/, '')}.`;
  });

  return S;
}

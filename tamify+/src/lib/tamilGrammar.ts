/**
 * Offline Tamil grammar & spelling check for official letters (no network, no key).
 *
 * Deliberately conservative: it only flags patterns that are almost always wrong
 * in formal Tamil, so the automatic check does not nag about correct text.
 *  - Sandhi (புணர்ச்சி): வல்லினம் மிகும் / மிகா at a word boundary.
 *  - Spelling: common misspellings of official-letter words (ல/ள/ழ, ர/ற, ன/ண …).
 *  - "-ப்படு" passive forms missing the doubled ப்.
 *  - A space before a comma; the same word typed twice.
 * Every issue is a suggestion the user accepts or ignores; nothing is changed silently.
 */

export type GrammarKind = 'sandhi' | 'spelling' | 'spacing' | 'repeat';

export interface GrammarIssue {
  /** Stable key for "ignore" (same text, same fix). */
  key: string;
  start: number;
  end: number;
  original: string;
  suggestion: string;
  kind: GrammarKind;
  /** Short reason, Tamil first. */
  message: string;
}

const TA = '஀-௿';
const WORD = new RegExp(`[${TA}]+`, 'g');
const PULLI = '்';
const VALLINAM_START = new Set(['க', 'ச', 'த', 'ப']);

/** Words after which a following க/ச/த/ப doubles (சுட்டு, வினா). */
const DEMONSTRATIVES = new Set(['அந்த', 'இந்த', 'எந்த', 'அங்கு', 'இங்கு', 'எங்கு', 'அப்படி', 'இப்படி', 'எப்படி']);
/** Explicit accusative pronouns (the general ஐ-ending test would also catch nouns like சோதனை). */
const ACCUSATIVE_WORDS = new Set(['அதனை', 'இதனை', 'எதனை', 'தங்களை', 'தம்மை', 'என்னை', 'உங்களை', 'அவரை', 'இவரை']);

const NAME_AFTER_INITIALS = new RegExp(`(^|[^${TA}])[${TA}]{1,4}\.\s?$`);
const NOT_INFINITIVE = new Set(['தக்க', 'மிக்க', 'பக்க', 'அக்க', 'ஒக்க']);
/** Words that are correctly repeated ("மீண்டும் மீண்டும்"). */
const REPEAT_OK = new Set(['மீண்டும்', 'மெல்ல', 'சிறிது', 'கொஞ்சம்', 'தனி', 'அவ்வப்போது', 'வேறு', 'பல', 'சில']);

interface Rule {
  test: (w1: string) => boolean;
  double: boolean;
  message: string;
}

const SANDHI_RULES: Rule[] = [
  { test: (w) => DEMONSTRATIVES.has(w), double: true, message: 'சுட்டு/வினாச் சொல்லின் பின் வல்லினம் மிகும்' },
  { test: (w) => w === 'என', double: true, message: '"என" என்பதன் பின் வல்லினம் மிகும்' },
  {
    // Accusative -ஐ: கடிதத்தை, அறிக்கையை, ஆவணங்களை, அவற்றை (not nouns that merely end in ை).
    test: (w) => ACCUSATIVE_WORDS.has(w) || /(த்தை|யை|களை|ற்றை)$/.test(w),
    double: true,
    message: 'இரண்டாம் வேற்றுமை (ஐ) உருபின் பின் வல்லினம் மிகும்',
  },
  { test: (w) => /(க்கு|ற்கு)$/.test(w), double: true, message: 'நான்காம் வேற்றுமை (கு) உருபின் பின் வல்லினம் மிகும்' },
  { test: (w) => w.length > 2 && /ாக$/.test(w), double: true, message: '"ஆக" என முடியும் சொல்லின் பின் வல்லினம் மிகும்' },
  {
    // Infinitive (செய என் எச்சம்): அனுப்ப, தெரிவிக்க, செய்ய, கொள்ள, வழங்க.
    // Not relative participles (உள்ள, தெரிவித்துள்ள) or adjectives (தக்க, மிக்க).
    test: (w) => w.length > 2 && (/(ப்ப|க்க|ய்ய|ங்க)$/.test(w) || /கொள்ள$/.test(w)) && !NOT_INFINITIVE.has(w),
    double: true,
    message: 'செய என் எச்சத்தின் பின் வல்லினம் மிகும்',
  },
  {
    // வன்தொடர் குற்றியலுகரம் வினையெச்சம்: குறித்து, இணைத்து, கேட்டு, பெற்று.
    test: (w) => w.length > 2 && /(த்து|ட்டு|ற்று)$/.test(w),
    double: true,
    message: 'வன்தொடர்க் குற்றியலுகரத்தின் பின் வல்லினம் மிகும்',
  },
  {
    // மென்/இடைத்தொடர் வினையெச்சம்: வந்து, இருந்து, செய்து — no doubling.
    test: (w) => /(ந்து|ய்து)$/.test(w),
    double: false,
    message: 'மென்/இடைத்தொடர் வினையெச்சத்தின் பின் வல்லினம் மிகாது',
  },
  { test: (w) => ['அது', 'இது', 'எது', 'அவை', 'இவை', 'எவை'].includes(w), double: false, message: 'அது/இது/அவை பின் வல்லினம் மிகாது' },
];

/** Common misspellings in official letters (wrong stem → right stem). */
const SPELLING: Array<[RegExp, string, string]> = [
  [/அலுவள/g, 'அலுவல', 'அலுவலர் / அலுவலகம் (ல)'],
  [/செயளா/g, 'செயலா', 'செயலாளர் (ல)'],
  [/ஆசிறிய/g, 'ஆசிரிய', 'ஆசிரியர் (ரி)'],
  [/தலமை/g, 'தலைமை', 'தலைமை'],
  [/தெறிவி/g, 'தெரிவி', 'தெரிவி (ரி)'],
  [/கேட்டுக்கொல்ல/g, 'கேட்டுக்கொள்ள', 'கேட்டுக்கொள்ள (ள்ள)'],
  [/கேட்டுகொள்/g, 'கேட்டுக்கொள்', 'கேட்டுக்கொள் (க் மிகும்)'],
  [/முதண்மை/g, 'முதன்மை', 'முதன்மை (ன்)'],
  [/கோறிக்கை/g, 'கோரிக்கை', 'கோரிக்கை (ரி)'],
  [/விண்னப்ப/g, 'விண்ணப்ப', 'விண்ணப்பம் (ண்ண)'],
  [/பரிசீளனை/g, 'பரிசீலனை', 'பரிசீலனை (ல)'],
  [/சம்மந்த/g, 'சம்பந்த', 'சம்பந்தம்'],
  [/வேன்டு/g, 'வேண்டு', 'வேண்டும் (ண்)'],
  [/இனை(ப்பு|த்து|க்க|ந்த)/g, 'இணை$1', 'இணைப்பு / இணைத்து (ண)'],
  [/உத்திரவு/g, 'உத்தரவு', 'உத்தரவு'],
  [/அரசானை/g, 'அரசாணை', 'அரசாணை (ண)'],
  [/ஆனையர்/g, 'ஆணையர்', 'ஆணையர் (ண)'],
  [/ஆனையம்/g, 'ஆணையம்', 'ஆணையம் (ண)'],
  [/(ஆ|ா)ன்டு/g, '$1ண்டு', 'ஆண்டு (ண்)'],
  [/ஒப்புதள்/g, 'ஒப்புதல்', 'ஒப்புதல் (ல்)'],
  [/சமர்பி/g, 'சமர்ப்பி', 'சமர்ப்பி (ப்ப)'],
  [/பனி(?=யில்|யிட|மாறுதல்|நியமன|நிரவல்|மூப்பு|ப்பதிவேடு|யாளர்|க்கால)/g, 'பணி', 'பணி (ண) — பனி = snow'],
  [/பல்லி(?=க்\s*கல்வி|\s+கல்வி|த்\s*தலைமை|யில்\s)/g, 'பள்ளி', 'பள்ளி (ள்ள) — பல்லி = lizard'],
  [/உயற்வு/g, 'உயர்வு', 'உயர்வு (ர்)'],
  [/தேற்வு/g, 'தேர்வு', 'தேர்வு (ர்)'],
  [/மாறுதள்/g, 'மாறுதல்', 'மாறுதல் (ல்)'],
  [/சான்றிதல்/g, 'சான்றிதழ்', 'சான்றிதழ் (ழ்)'],
  [/வி(?:ப|வ)றம்/g, 'விவரம்', 'விவரம் (வ, ர)'],
  [/பெறுனர்/g, 'பெறுநர்', 'பெறுநர் (ந)'],
  [/அனுப்புனர்/g, 'அனுப்புநர்', 'அனுப்புநர் (ந)'],
  [/பார்வயில்/g, 'பார்வையில்', 'பார்வையில்'],
  [/ஓய்வுதிய/g, 'ஓய்வூதிய', 'ஓய்வூதியம் (வூ)'],
  [new RegExp(`(?<![${TA}])நகள்(?![${TA}])`, 'g'), 'நகல்', 'நகல் (ல்)'],
];

const keyOf = (original: string, suggestion: string, kind: GrammarKind) => `${kind}:${original}→${suggestion}`;

function hardOf(first: string) {
  return first + PULLI;
}

function stripHard(w: string) {
  return w.replace(/[கசதப]்$/, '');
}

/** Check one text; issues are sorted by position and never overlap. */
export function checkTamilText(text: string): GrammarIssue[] {
  if (!text || !/[஀-௿]/.test(text)) return [];
  const out: GrammarIssue[] = [];
  const push = (start: number, end: number, suggestion: string, kind: GrammarKind, message: string) => {
    const original = text.slice(start, end);
    if (original === suggestion) return;
    out.push({ key: keyOf(original, suggestion, kind), start, end, original, suggestion, kind, message });
  };

  // 1. Spelling list.
  for (const [re, right, message] of SPELLING) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const fixed = right.replace(/\$(\d)/g, (_, n) => m[Number(n)] ?? '');
      push(m.index!, m.index! + m[0].length, fixed, 'spelling', message);
    }
  }

  // 2. Passive "-ப்படு" missing ப்: அனுப்பபடுகிறது → அனுப்பப்படுகிறது.
  for (const m of text.matchAll(new RegExp(`(?<=[${TA}])([க-ஹ])(பட(?:ு|்ட|ும்|ாது|வில்லை|ி))`, 'g'))) {
    push(m.index!, m.index! + m[0].length, `${m[1]}ப்${m[2]}`, 'sandhi', 'செயப்பாட்டு வினையில் ப் மிகும் (…ப்படு)');
  }

  // 3. Sandhi across a single space between two Tamil words.
  const words = [...text.matchAll(WORD)].map((m) => ({ w: m[0], s: m.index!, e: m.index! + m[0].length }));
  for (let i = 0; i + 1 < words.length; i++) {
    const a = words[i];
    const b = words[i + 1];
    const gap = text.slice(a.e, b.s);
    if (gap !== ' ') continue; // punctuation or a line break stops sandhi
    // Personal names after initials ("க.இரா.முத்து கிருஷ்ணன்") keep their own spelling.
    if (NAME_AFTER_INITIALS.test(text.slice(Math.max(0, a.s - 12), a.s))) continue;
    const first = b.w[0];
    if (!VALLINAM_START.has(first) || b.w[1] === PULLI) continue;
    const hard = hardOf(first);
    const bare = stripHard(a.w);
    const rule = SANDHI_RULES.find((r) => r.test(bare));
    if (!rule) continue;
    if (rule.double && !a.w.endsWith(hard)) {
      push(a.s, a.e, bare + hard, 'sandhi', rule.message);
    } else if (!rule.double && /[கசதப]்$/.test(a.w)) {
      push(a.s, a.e, bare, 'sandhi', rule.message);
    }
  }

  // 4. Space before a comma after Tamil text.
  for (const m of text.matchAll(new RegExp(`(?<=[${TA}]) +(?=,)`, 'g'))) {
    push(m.index!, m.index! + m[0].length, '', 'spacing', 'காற்புள்ளிக்கு முன் இடைவெளி தேவையில்லை');
  }

  // 5. The same word typed twice ("தெரிவிக்கப்படுகிறது தெரிவிக்கப்படுகிறது").
  for (let i = 0; i + 1 < words.length; i++) {
    const a = words[i];
    const b = words[i + 1];
    if (a.w === b.w && a.w.length > 2 && !REPEAT_OK.has(a.w) && text.slice(a.e, b.s) === ' ') {
      push(a.e, b.e, '', 'repeat', `ஒரே சொல் இருமுறை: "${a.w}"`);
    }
  }

  out.sort((x, y) => x.start - y.start || y.end - x.end);
  const kept: GrammarIssue[] = [];
  let lastEnd = -1;
  for (const it of out) {
    if (it.start < lastEnd) continue;
    kept.push(it);
    lastEnd = it.end;
  }
  return kept;
}

/** Apply one issue to the text it was found in. */
export function applyGrammarIssue(text: string, issue: GrammarIssue): string {
  if (text.slice(issue.start, issue.end) !== issue.original) return text; // text changed since the check
  return text.slice(0, issue.start) + issue.suggestion + text.slice(issue.end);
}

/** Apply many issues (from one check of the same text), right to left so offsets stay valid. */
export function applyGrammarIssues(text: string, issues: GrammarIssue[]): string {
  return [...issues].sort((a, b) => b.start - a.start).reduce((t, i) => applyGrammarIssue(t, i), text);
}

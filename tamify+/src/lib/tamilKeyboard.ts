/**
 * Tamil typing on a normal (English) keyboard, for the app's text boxes.
 *
 *  - Tamil99: the Government of Tamil Nadu standard layout (1999), the one the
 *    Tamil Virtual Academy keyboard drivers implement. Our own implementation of
 *    the published layout and its rules: a vowel key after a consonant gives the
 *    vowel sign; "f" is the pulli; a doubled consonant (க+க) and the nasal pairs
 *    ங்க ஞ்ச ண்ட ந்த ம்ப ன்ற get the pulli automatically.
 *  - Phonetic: type how it sounds (ammaa → அம்மா, thalaimai → தலைமை).
 *
 * Pure functions; the text box wiring lives in DictationField.
 */

export type KeyboardMode = 'off' | 'tamil99' | 'phonetic';

const PULLI = '்';

/** Independent vowel → vowel sign ('' = the inherent அ). */
const VOWEL_SIGN: Record<string, string> = {
  'அ': '', 'ஆ': 'ா', 'இ': 'ி', 'ஈ': 'ீ', 'உ': 'ு', 'ஊ': 'ூ',
  'எ': 'ெ', 'ஏ': 'ே', 'ஐ': 'ை', 'ஒ': 'ொ', 'ஓ': 'ோ', 'ஔ': 'ௌ',
};

const TAMIL99: Record<string, string> = {
  q: 'ஆ', w: 'ஈ', e: 'ஊ', r: 'ஐ', t: 'ஏ', y: 'ள', u: 'ற', i: 'ன', o: 'ட', p: 'ண', '[': 'ச', ']': 'ஞ',
  a: 'அ', s: 'இ', d: 'உ', f: PULLI, g: 'எ', h: 'க', j: 'ப', k: 'ம', l: 'த', ';': 'ந', "'": 'ய',
  z: 'ஔ', x: 'ஓ', c: 'ஒ', v: 'வ', b: 'ங', n: 'ல', m: 'ர', '/': 'ழ',
  Q: 'ஸ', W: 'ஷ', E: 'ஜ', R: 'ஹ', T: 'க்ஷ', Y: 'ஸ்ரீ', F: 'ஃ',
};

/** Nasal + stop pairs that Tamil99 joins with an automatic pulli. */
const AUTO_PULLI_PAIRS = new Set(['ஙக', 'ஞச', 'ணட', 'நத', 'மப', 'னற']);

const isConsonant = (s: string) => /^(?:[க-ஹ]|க்ஷ)$/.test(s);

export interface Tamil99State {
  /** The last key typed a consonant that has no vowel sign or pulli yet. */
  bareConsonant: string | null;
  /** That consonant already got an automatic pulli (no third in a row). */
  autoJoined: boolean;
}

export const tamil99Start = (): Tamil99State => ({ bareConsonant: null, autoJoined: false });

/**
 * Text to insert for one key in Tamil99 mode, or null when the key is not mapped
 * (let the browser handle it: space, digits, punctuation…).
 */
export function tamil99Key(key: string, state: Tamil99State): { insert: string; state: Tamil99State } | null {
  const ch = TAMIL99[key];
  if (ch === undefined) return null;
  const prev = state.bareConsonant;
  if (ch === PULLI) return { insert: prev ? PULLI : '', state: tamil99Start() };
  if (ch in VOWEL_SIGN) {
    if (prev) return { insert: VOWEL_SIGN[ch], state: tamil99Start() };
    return { insert: ch, state: tamil99Start() };
  }
  if (isConsonant(ch)) {
    const join = !!prev && !state.autoJoined && (prev === ch || AUTO_PULLI_PAIRS.has(prev + ch));
    return { insert: (join ? PULLI : '') + ch, state: { bareConsonant: ch, autoJoined: join } };
  }
  return { insert: ch, state: tamil99Start() }; // ஃ, ஸ்ரீ
}

// ---------------------------------------------------------------- phonetic

const PH_VOWELS: Array<[string, string]> = [
  ['aa', 'ஆ'], ['ai', 'ஐ'], ['au', 'ஔ'], ['ii', 'ஈ'], ['ee', 'ஈ'], ['uu', 'ஊ'], ['oo', 'ஓ'],
  ['A', 'ஆ'], ['I', 'ஈ'], ['U', 'ஊ'], ['E', 'ஏ'], ['O', 'ஓ'],
  ['a', 'அ'], ['i', 'இ'], ['u', 'உ'], ['e', 'எ'], ['o', 'ஒ'],
];

const PH_CONSONANTS: Array<[string, string]> = [
  ['ksh', 'க்ஷ'], ['ndr', 'ன்ற'], ['nth', 'ந்த'], ['ndh', 'ந்த'],
  ['ng', 'ங'], ['nj', 'ஞ'], ['ch', 'ச'], ['th', 'த'], ['dh', 'த'], ['zh', 'ழ'], ['sh', 'ஷ'], ['rr', 'ற'], ['nd', 'ண்ட'],
  ['k', 'க'], ['g', 'க'], ['q', 'க'], ['c', 'ச'], ['s', 'ச'], ['t', 'ட'], ['d', 'ட'], ['N', 'ண'],
  ['p', 'ப'], ['b', 'ப'], ['f', 'ஃப'], ['m', 'ம'], ['y', 'ய'], ['r', 'ர'], ['l', 'ல'], ['v', 'வ'], ['w', 'வ'],
  ['L', 'ள'], ['R', 'ற'], ['j', 'ஜ'], ['S', 'ஸ'], ['h', 'ஹ'], ['x', 'க்ஸ'], ['z', 'ஸ'],
  ['n', 'ன'], // ந at the start of a word (see below)
];

/** Roman letters typed for one word → Tamil. */
export function phoneticToTamil(roman: string): string {
  type Unit = { kind: 'v' | 'c'; t: string };
  const units: Unit[] = [];
  let i = 0;
  while (i < roman.length) {
    const rest = roman.slice(i);
    const v = PH_VOWELS.find(([r]) => rest.startsWith(r));
    const c = PH_CONSONANTS.find(([r]) => rest.startsWith(r));
    // Prefer the longer match; consonant clusters win ties ("ai" vs none).
    if (c && (!v || c[0].length >= v[0].length)) {
      let t = c[1];
      if (c[0] === 'n' && units.length === 0) t = 'ந'; // word-initial n is ந
      units.push({ kind: 'c', t });
      i += c[0].length;
    } else if (v) {
      units.push({ kind: 'v', t: v[1] });
      i += v[0].length;
    } else {
      units.push({ kind: 'v', t: roman[i] }); // not a letter we know: keep it
      i++;
    }
  }
  let out = '';
  for (let k = 0; k < units.length; k++) {
    const u = units[k];
    if (u.kind === 'c') {
      const next = units[k + 1];
      if (next && next.kind === 'v' && next.t in VOWEL_SIGN) {
        out += u.t + VOWEL_SIGN[next.t];
        k++;
      } else out += u.t + PULLI;
    } else out += u.t;
  }
  return out;
}

/** Keys the phonetic mode collects into the current word. */
export const isPhoneticLetter = (key: string) => /^[a-zA-Z]$/.test(key);

/**
 * Password generator with multiple modes:
 * - random: character-based with configurable charset
 * - passphrase: wordlist-based (EFF large wordlist)
 * - pronounceable: consonant-vowel alternation
 * - pattern: user-defined pattern like "Aaa-999-!!!"
 */

import type { GeneratorSettings, GeneratedPassword } from '@/types';

// ─── Character Sets ───────────────────────────────────────────────────────────

const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
const NUMBERS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}|;:,.<>?';
const AMBIGUOUS = /[0Ol1I]/g;

const CONSONANTS = 'bcdfghjklmnpqrstvwxyz';
const VOWELS = 'aeiou';

// ─── EFF Large Wordlist (subset — 256 words for offline operation) ────────────

const WORDLIST = [
  'ability','above','absent','access','account','achieve','across','action','active',
  'actual','adapt','adjust','admit','adopt','adult','advice','afraid','after','again',
  'agent','agree','ahead','alarm','album','alert','alien','align','alive','alone',
  'along','already','alter','always','amount','angel','anger','angle','animal','answer',
  'apply','arena','argue','arise','arrow','aside','asset','assume','atlas','avoid',
  'award','aware','awful','badge','basic','batch','beach','begin','below','bench',
  'bingo','birth','black','blade','blame','blank','blend','block','blown','board',
  'bonus','boost','bound','brain','brave','break','brick','bring','broke','brook',
  'brush','build','burst','buyer','cabin','cable','cache','cargo','carry','catch',
  'cause','chain','chair','charm','chart','chase','check','chess','chief','child',
  'civic','civil','claim','clash','clean','clear','click','cliff','climb','clock',
  'clone','close','cloud','coach','coast','coral','cough','could','count','court',
  'cover','crash','crazy','cream','creek','crime','crisp','crown','crush','crystal',
  'cubic','cycle','daily','dance','daring','data','datum','debut','decoy','delta',
  'demon','depot','depth','derby','desert','detail','devil','digit','diode','disco',
  'disk','dodge','doing','drain','drama','dream','drill','drone','drive','drown',
  'dunno','eagle','early','earth','eight','elder','elite','ember','empty','enemy',
  'enjoy','enter','entry','equal','error','essay','event','exact','excel','extra',
  'fable','faith','false','fancy','fatal','favor','feast','fence','fever','fiber',
  'field','fifth','fight','final','first','fixed','flame','flash','fleet','flesh',
  'float','flood','floor','fluid','flute','focus','force','forge','forte','found',
  'frame','frank','fresh','front','frost','fruit','fully','funny','future','gamma',
  'ghost','given','globe','gloom','glory','glove','going','grace','grade','grant',
  'graph','grasp','great','green','greet','grill','grime','grind','groan','group',
  'grove','grown','guard','guess','guide','guild','guilt','gusto','happy','hardy',
  'harsh','haven','heart','heavy','hence','hinge','honor','hope','hotel','house',
  'human','humor','hurry','hyper','ideal','image','inbox','index','indie','inner',
  'input','inter','intro','issue','ivory','japan','jewel','joint','judge','juice',
  'jumbo','karma','knife','knock','known','label','large','laser','later','laugh',
  'layer','learn','legal','level','light','limit','liver','local','lodge','login',
  'loose','lower','lucky','lunar','magic','major','maker','march','match','media',
  'merge','merit','metal','minor','minus','mixer','modal','model','money','month',
  'moral','motor','mount','mouse','music','naive','nerve','network','ninja','noble',
  'noise','north','noter','novel','nurse','nymph','ocean','offer','often','olive',
  'onset','opera','optic','order','other','outer','owned','oxide','ozone','panel',
  'panic','paper','party','patch','pause','peace','pedal','penny','pilot','pizza',
  'place','plain','plane','plant','plate','plaza','plumb','plume','point','polar',
  'porta','posed','power','press','price','pride','prime','print','prior','probe',
  'proxy','psalm','query','quest','queue','quick','quiet','quota','quote','rally',
  'ranch','range','rapid','reach','ready','realm','rebel','relay','remix','repay',
  'reset','rider','right','risky','rival','river','robot','rocky','round','route',
  'royal','rugby','ruler','rural','saved','scale','scene','score','scout','screw',
  'share','shark','sharp','sheep','shelf','shell','shift','shine','shirt','shock',
  'shore','short','shown','sight','sigma','silly','since','sixth','sixty','sized',
  'skill','slate','sleep','slide','slope','small','smart','smash','smile','smoke',
  'solar','solid','solve','sonic','sorry','sound','south','space','spare','spark',
  'spawn','spend','spice','split','spoke','sport','spray','stack','staff','stage',
  'stake','stale','stamp','stand','stark','start','state','steal','steam','steel',
  'steep','steer','stern','stick','still','stock','stood','store','storm','story',
  'stove','strap','straw','strip','stuck','study','style','sugar','suite','sunny',
  'super','surge','swamp','sweep','sweet','swift','swing','table','taken','taste',
  'teach','teams','teeth','tempo','tense','tenth','theft','theme','there','thick',
  'thing','think','third','those','three','threw','throw','tiger','tight','timer',
  'title','today','token','total','touch','tough','track','trade','trail','train',
  'trait','trick','tried','troop','truck','truly','trump','trust','truth','twist',
  'typed','under','unity','until','upper','upset','usage','usual','valid','valve',
  'vault','valor','video','vigor','viral','vista','vital','vivid','voice','voted',
  'wages','watch','water','weary','weigh','weird','wheel','where','which','while',
  'white','whole','wider','world','worth','would','wrist','write','young','youth'
];

// ─── Secure Random ────────────────────────────────────────────────────────────

function secureRandomInt(max: number): number {
  const range = max;
  const bytesNeeded = Math.ceil(Math.log2(range) / 8) + 1;
  const maxAccepted = 256 ** bytesNeeded - (256 ** bytesNeeded % range);
  let value: number;
  do {
    const bytes = crypto.getRandomValues(new Uint8Array(bytesNeeded));
    value = bytes.reduce((acc, byte, i) => acc + byte * 256 ** i, 0);
  } while (value >= maxAccepted);
  return value % range;
}

function securePickChar(charset: string): string {
  return charset[secureRandomInt(charset.length)];
}

function securePickWord(): string {
  return WORDLIST[secureRandomInt(WORDLIST.length)];
}

// ─── Entropy Calculation ──────────────────────────────────────────────────────

function calculateEntropy(password: string, charsetSize: number): number {
  return Math.log2(charsetSize ** password.length);
}

function entropyToStrength(entropy: number): GeneratedPassword['strength'] {
  if (entropy < 28) return 0;
  if (entropy < 36) return 1;
  if (entropy < 60) return 2;
  if (entropy < 80) return 3;
  return 4;
}

const STRENGTH_LABELS: GeneratedPassword['strengthLabel'][] = [
  'Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'
];

// ─── Main Generator ───────────────────────────────────────────────────────────

export function generatePassword(settings: GeneratorSettings): GeneratedPassword {
  switch (settings.mode) {
    case 'passphrase': return generatePassphrase(settings);
    case 'pronounceable': return generatePronounceable(settings);
    case 'pattern': return generatePattern(settings);
    default: return generateRandom(settings);
  }
}

export function generateMultiple(settings: GeneratorSettings, count = 5): GeneratedPassword[] {
  return Array.from({ length: count }, () => generatePassword(settings));
}

function generateRandom(settings: GeneratorSettings): GeneratedPassword {
  let charset = '';
  const required: string[] = [];

  if (settings.uppercase) { charset += UPPERCASE; required.push(securePickChar(UPPERCASE)); }
  if (settings.lowercase) { charset += LOWERCASE; required.push(securePickChar(LOWERCASE)); }
  if (settings.numbers) { charset += NUMBERS; required.push(securePickChar(NUMBERS)); }
  if (settings.symbols) { charset += SYMBOLS; required.push(securePickChar(SYMBOLS)); }

  if (!charset) charset = LOWERCASE + NUMBERS;

  if (settings.excludeAmbiguous) charset = charset.replace(AMBIGUOUS, '');

  const remaining = settings.length - required.length;
  const fill = Array.from({ length: Math.max(0, remaining) }, () => securePickChar(charset));

  // Shuffle required + fill using Fisher-Yates
  const all = [...required, ...fill];
  for (let i = all.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [all[i], all[j]] = [all[j], all[i]];
  }

  const password = all.join('');
  const entropy = calculateEntropy(password, charset.length);
  const strength = entropyToStrength(entropy);

  return { password, entropy, strength, strengthLabel: STRENGTH_LABELS[strength] };
}

function generatePassphrase(settings: GeneratorSettings): GeneratedPassword {
  const count = settings.wordCount ?? 4;
  const sep = settings.separator ?? '-';
  const words = Array.from({ length: count }, () => {
    let word = securePickWord();
    if (settings.capitalize) word = word.charAt(0).toUpperCase() + word.slice(1);
    return word;
  });

  if (settings.includeNumber) {
    const pos = secureRandomInt(words.length);
    words[pos] += secureRandomInt(99).toString().padStart(2, '0');
  }

  const password = words.join(sep);
  const entropy = Math.log2(WORDLIST.length ** count);
  const strength = entropyToStrength(entropy);

  return { password, entropy, strength, strengthLabel: STRENGTH_LABELS[strength] };
}

function generatePronounceable(settings: GeneratorSettings): GeneratedPassword {
  const chars: string[] = [];
  let useConsonant = secureRandomInt(2) === 0;

  while (chars.length < settings.length) {
    if (useConsonant) {
      chars.push(securePickChar(CONSONANTS));
    } else {
      chars.push(securePickChar(VOWELS));
    }
    // Occasionally double a letter for natural feel
    if (secureRandomInt(5) === 0 && chars.length < settings.length) {
      chars.push(chars[chars.length - 1]);
    }
    useConsonant = !useConsonant;
  }

  if (settings.numbers && chars.length > 4) {
    const pos = secureRandomInt(chars.length - 2) + 1;
    chars.splice(pos, 0, securePickChar(NUMBERS));
  }

  const password = chars.slice(0, settings.length).join('');
  const charsetSize = CONSONANTS.length + VOWELS.length + (settings.numbers ? NUMBERS.length : 0);
  const entropy = calculateEntropy(password, charsetSize);
  const strength = entropyToStrength(entropy);

  return { password, entropy, strength, strengthLabel: STRENGTH_LABELS[strength] };
}

function generatePattern(settings: GeneratorSettings): GeneratedPassword {
  const pattern = settings.pattern ?? 'Aaaa-999-!!';
  const result: string[] = [];

  for (const char of pattern) {
    switch (char) {
      case 'A': result.push(securePickChar(UPPERCASE)); break;
      case 'a': result.push(securePickChar(LOWERCASE)); break;
      case '9': result.push(securePickChar(NUMBERS)); break;
      case '!': result.push(securePickChar(SYMBOLS)); break;
      case 'X': result.push(securePickChar(UPPERCASE + LOWERCASE + NUMBERS)); break;
      default: result.push(char);
    }
  }

  const password = result.join('');
  const entropy = calculateEntropy(password, 72);
  const strength = entropyToStrength(entropy);

  return { password, entropy, strength, strengthLabel: STRENGTH_LABELS[strength] };
}

// ─── Password Strength Analyzer (for existing passwords) ─────────────────────

export function analyzePassword(password: string): GeneratedPassword {
  let charset = 0;
  if (/[A-Z]/.test(password)) charset += UPPERCASE.length;
  if (/[a-z]/.test(password)) charset += LOWERCASE.length;
  if (/[0-9]/.test(password)) charset += NUMBERS.length;
  if (/[^A-Za-z0-9]/.test(password)) charset += SYMBOLS.length;
  if (!charset) charset = 26;

  const entropy = calculateEntropy(password, charset);
  const strength = entropyToStrength(entropy);

  return { password, entropy, strength, strengthLabel: STRENGTH_LABELS[strength] };
}

export const DEFAULT_GENERATOR_SETTINGS: GeneratorSettings = {
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: true,
  mode: 'random',
  wordCount: 4,
  separator: '-',
  pattern: 'Aaa-999-!!!',
  capitalize: true,
  includeNumber: true
};

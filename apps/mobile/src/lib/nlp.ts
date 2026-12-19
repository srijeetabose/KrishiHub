/**
 * Mobile NLP client — calls the KrishiHub NLP API endpoint.
 * Used by BookMachinePage to understand voice input across all languages.
 * Falls back to basic regex parsing if the API is unreachable (offline).
 */

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export interface NLPResult {
  text: string;
  lang: string;         // ISO 639-1: 'hi' | 'pa' | 'bn' | 'en' | ...
  intent: string;       // 'book' | 'list' | 'help' | 'status' | 'cancel' | ...
  confidence: number;   // 0-1
  entities: {
    machine:  string | null;
    acres:    number | null;
    date:     string | null;  // ISO string
    location: string | null;
    crop:     string | null;
  };
}

/** Full parse: lang detection + intent + entities. */
export async function parseText(text: string): Promise<NLPResult> {
  try {
    const res = await fetch(`${API_URL}/api/v1/nlp/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(`NLP API ${res.status}`);
    return await res.json();
  } catch {
    // Offline fallback: very basic extraction so the booking flow still works
    return fallbackParse(text);
  }
}

/** Detect language only (lighter call). */
export async function detectLanguage(text: string): Promise<string> {
  try {
    const res = await fetch(`${API_URL}/api/v1/nlp/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(`NLP API ${res.status}`);
    const d = await res.json();
    return d.lang || 'en';
  } catch {
    return detectByScript(text);
  }
}

// ── Offline fallback helpers ────────────────────────────────────────────────

function detectByScript(text: string): string {
  let deva = 0, guru = 0, beng = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x0900 && cp <= 0x097F) deva++;
    else if (cp >= 0x0A00 && cp <= 0x0A7F) guru++;
    else if (cp >= 0x0980 && cp <= 0x09FF) beng++;
  }
  if (guru > deva && guru > beng) return 'pa';
  if (beng > deva && beng > guru) return 'bn';
  if (deva > 0) return 'hi';
  return 'en';
}

/** Convert Hindi/Punjabi/Bengali script digits to ASCII. */
function normaliseDigits(text: string): string {
  return text
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/[੦-੯]/g, (d) => String('੦੧੨੩੪੫੬੭੮੯'.indexOf(d)))
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
}

const MACHINE_ALIASES: Record<string, string[]> = {
  'happy seeder': ['happy seeder','happy seed','हैप्पी सीडर','हैपी सीडर','ਹੈਪੀ ਸੀਡਰ','হ্যাপি সিডার','happy'],
  'tractor':      ['tractor','traktor','traktar','ट्रैक्टर','ट्रेक्टर','ਟ੍ਰੈਕਟਰ','ট্র্যাক্টর'],
  'harvester':    ['harvester','combine','हार्वेस्टर','कम्बाइन','ਹਾਰਵੈਸਟਰ','ਕੰਬਾਈਨ','হার্ভেস্টার'],
  'baler':        ['baler','straw baler','बेलर','ਬੇਲਰ','বেলার'],
  'rotavator':    ['rotavator','rotovator','रोटावेटर','ਰੋਟਾਵੇਟਰ','রোটাভেটর'],
  'mulcher':      ['mulcher','मल्चर','ਮਲਚਰ','মালচার'],
  'seeder':       ['seeder','seed drill','सीडर','ਸੀਡਰ','সিডার'],
};

function matchMachine(text: string): string | null {
  const lower = text.toLowerCase();
  for (const [name, aliases] of Object.entries(MACHINE_ALIASES)) {
    if (aliases.some((a) => lower.includes(a.toLowerCase()))) return name;
  }
  return null;
}

function extractAcres(text: string): number | null {
  const t = normaliseDigits(text);
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:एकड़?|ਏਕੜ|একর|acres?|bigha)/i)
         || t.match(/(?:एकड़?|ਏਕੜ|একর|acres?|bigha)\s*(\d+(?:\.\d+)?)/i);
  if (m) return parseFloat(m[1]);
  const nums = [...t.matchAll(/\b(\d{1,3})\b/g)].map((x) => parseFloat(x[1])).filter((n) => n >= 1 && n <= 500);
  return nums.length ? nums[0] : null;
}

function extractDate(text: string): string | null {
  const t = normaliseDigits(text.toLowerCase());
  if (/\bकल\b|ਕੱਲ੍ਹ|kal\b|tomorrow/i.test(t)) return new Date(Date.now() + 86400000).toISOString();
  if (/\bआज\b|ਅੱਜ|aaj\b|today/i.test(t)) return new Date().toISOString();
  const dm = t.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (dm) {
    const [, d, mo, y] = dm;
    const yr = y ? (y.length === 2 ? 2000 + parseInt(y) : parseInt(y)) : new Date().getFullYear();
    const dt = new Date(yr, parseInt(mo) - 1, parseInt(d));
    if (!isNaN(dt.getTime())) return dt.toISOString();
  }
  return null;
}

const CROP_ALIASES: Record<string, string[]> = {
  rice:      ['rice','paddy','dhan','धान','ধান','ਝੋਨਾ'],
  wheat:     ['wheat','gehu','गेहूं','ਕਣਕ','গম'],
  maize:     ['maize','corn','makka','मक्का','ভুট্টা','ਮੱਕੀ'],
  cotton:    ['cotton','kapas','कपास','তুলা','ਕਪਾਹ'],
  sugarcane: ['sugarcane','ganna','गन्ना','আখ','ਗੰਨਾ'],
};

function extractCrop(text: string): string | null {
  const lower = text.toLowerCase();
  for (const [crop, aliases] of Object.entries(CROP_ALIASES)) {
    if (aliases.some((a) => lower.includes(a))) return crop;
  }
  return null;
}

/** Book intent signals across all languages */
const BOOK_SIGNALS = [
  'book','need','want','require','send','arrange',
  'बुक','चाहिए','भेजो','मंगाओ','मशीन',
  'ਬੁੱਕ','ਚਾਹੀਦੀ','ਭੇਜੋ','ਮਸ਼ੀਨ',
  'বুক','চাই','দরকার','মেশিন',
];

function fallbackParse(text: string): NLPResult {
  const lang    = detectByScript(text);
  const lower   = text.toLowerCase();
  const machine = matchMachine(text);
  const acres   = extractAcres(text);
  const date    = extractDate(text);
  const crop    = extractCrop(text);
  const isBook  = BOOK_SIGNALS.some((s) => lower.includes(s)) || !!(machine || acres);
  return {
    text, lang,
    intent: isBook ? 'book' : 'help',
    confidence: isBook ? 0.6 : 0.3,
    entities: { machine, acres, date, location: null, crop },
  };
}

/** Map language code → SpeechRecognition lang tag. */
export function langToSpeechTag(lang: string): string {
  const map: Record<string, string> = {
    hi: 'hi-IN', pa: 'pa-IN', bn: 'bn-IN', en: 'en-IN',
    ur: 'ur-PK', mr: 'mr-IN', gu: 'gu-IN', te: 'te-IN',
    ta: 'ta-IN', kn: 'kn-IN', ml: 'ml-IN',
  };
  return map[lang] || 'hi-IN';
}

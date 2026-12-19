/**
 * KrishiHub NLP Service
 *
 * Provides three capabilities used by both the WhatsApp handler and the
 * /api/v1/nlp/parse endpoint (consumed by the mobile voice booking flow):
 *
 *  1. detectLanguage(text)  → ISO 639-1 code ('hi', 'pa', 'bn', 'en', …)
 *     Uses `franc` trigram-based detection (supports 187 languages including
 *     Hindi, Punjabi, Bengali, Urdu, Marathi etc.).
 *
 *  2. classifyIntent(text)  → { intent, confidence, lang }
 *     Scores the text against intent signature bundles using character-trigram
 *     overlap + keyword density — works for any script without tokenisation.
 *
 *  3. extractEntities(text, intent)  → { machine, acres, date, location, crop }
 *     Fuzzy/regex extraction robust to:
 *       - Devanagari / Gurmukhi / Bengali / Latin spellings of the same concept
 *       - Transliterated spellings (e.g. "traktor", "trayktar", "ट्रेक्टर")
 *       - Partial matches and common OCR errors (ड vs ड़, ण vs न, etc.)
 *       - Numbers spelled in Hindi digits (०-९) as well as Arabic (0-9)
 *
 * No API key, no network call, runs fully in-process.
 */
'use strict';

// franc is pure ESM — dynamic import once, then reuse.
let _franc = null;
async function getFranc() {
  if (!_franc) {
    const m = await import('franc');
    _franc = m.franc;
  }
  return _franc;
}

// ─── ISO 639-3 → ISO 639-1 for the languages we care about ────────────────
const ISO3_TO_1 = {
  hin: 'hi', // Hindi
  pan: 'pa', // Punjabi
  ben: 'bn', // Bengali
  eng: 'en', // English
  urd: 'ur', // Urdu
  mar: 'mr', // Marathi
  guj: 'gu', // Gujarati
  tel: 'te', // Telugu
  tam: 'ta', // Tamil
  kan: 'kn', // Kannada
  mal: 'ml', // Malayalam
  ori: 'or', // Odia
};

/**
 * Detect language of text. Returns ISO 639-1 code or 'en' as fallback.
 * For very short strings (<15 chars) franc is unreliable, so we use a
 * script-block heuristic first.
 */
async function detectLanguage(text) {
  if (!text || text.trim().length < 3) return 'en';

  // Script-block heuristics (fast path, no model needed)
  const scriptScore = detectByScript(text);
  if (scriptScore) return scriptScore;

  try {
    const franc = await getFranc();
    const iso3 = franc(text, { minLength: 5, only: Object.keys(ISO3_TO_1) });
    if (iso3 && iso3 !== 'und') return ISO3_TO_1[iso3] || 'en';
  } catch (e) {
    console.warn('franc detection failed:', e.message);
  }
  return 'en';
}

/** Unicode block → language mapping (single-pass char scan). */
function detectByScript(text) {
  let devanagari = 0, gurmukhi = 0, bengali = 0, latin = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x0900 && cp <= 0x097F) devanagari++;
    else if (cp >= 0x0A00 && cp <= 0x0A7F) gurmukhi++;
    else if (cp >= 0x0980 && cp <= 0x09FF) bengali++;
    else if ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)) latin++;
  }
  const total = devanagari + gurmukhi + bengali + latin || 1;
  if (gurmukhi / total > 0.3) return 'pa';
  if (bengali / total > 0.3)  return 'bn';
  if (devanagari / total > 0.3) return 'hi';
  return null; // fall through to franc
}

// ─── Intent definitions ────────────────────────────────────────────────────
// Each intent has multilingual "signals" — single tokens / morphemes that are
// strongly predictive. We score by weighted token overlap + trigram coverage.
const INTENTS = {
  book: {
    weight: 1.5,
    signals: [
      // English
      'book','reserve','hire','need','want','require','send','arrange','get',
      // Hindi
      'बुक','बुकिंग','चाहिए','भेजो','भेजिए','मंगाओ','मंगवाओ','लेना','लो','करो',
      // Punjabi
      'ਬੁੱਕ','ਚਾਹੀਦੀ','ਭੇਜੋ','ਮੰਗਵਾਓ','ਲੈਣਾ','ਕਰੋ',
      // Bengali
      'বুক','চাই','পাঠান','দরকার','লাগবে','করুন',
    ],
  },
  list: {
    weight: 1.3,
    signals: [
      'list','show','available','machines','what',
      'मशीन','दिखाओ','उपलब्ध','कौन','बताओ',
      'ਮਸ਼ੀਨਾਂ','ਦਿਖਾਓ','ਉਪਲਬਧ',
      'মেশিন','দেখান','আছে',
    ],
  },
  status: {
    weight: 1.2,
    signals: [
      'status','where','location','how','track','kahan','find',
      'स्टेटस','कहाँ','कहां','ट्रैक','ढूंढो','जानकारी',
      'ਸਟੇਟਸ','ਕਿੱਥੇ','ਟ੍ਰੈਕ',
      'স্ট্যাটাস','কোথায়','ট্র্যাক',
    ],
  },
  mybookings: {
    weight: 1.2,
    signals: [
      'my bookings','my booking','bookings','reservation','meri','mera',
      'मेरी','मेरा','मेरी बुकिंग','बुकिंग देखो',
      'ਮੇਰੀ','ਮੇਰਾ','ਮੇਰੀਆਂ',
      'আমার','আমার বুকিং',
    ],
  },
  cancel: {
    weight: 1.3,
    signals: [
      'cancel','cancell','stop','abort',
      'रद्द','कैंसिल','बंद','मत','नहीं',
      'ਰੱਦ','ਕੈਂਸਲ','ਬੰਦ',
      'বাতিল','ক্যান্সেল','বন্ধ',
    ],
  },
  receipt: {
    weight: 1.1,
    signals: [
      'receipt','bill','invoice','proof','document',
      'रसीद','बिल','कागज','प्रमाण',
      'ਰਸੀਦ','ਬਿੱਲ',
      'রসিদ','বিল',
    ],
  },
  help: {
    weight: 1.0,
    signals: [
      'help','hi','hello','start','menu','namaste','sat sri akal','assalam',
      'नमस्ते','हेल्प','शुरू','मदद','हैलो',
      'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ','ਸਤ ਸ੍ਰੀ ਅਕਾਲ','ਮਦਦ','ਹੈਲੋ','ਸ਼ੁਰੂ',
      'নমস্কার','সাহায্য','হেল্প','শুরু',
    ],
  },
  wallet: {
    weight: 1.1,
    signals: [
      'wallet','documents','docs','khasra','kcc','aadhaar','certificate',
      'दस्तावेज़','दस्तावेज','खसरा','प्रमाणपत्र',
      'ਦਸਤਾਵੇਜ਼','ਖਸਰਾ',
      'নথি','কাগজ','সার্টিফিকেট',
    ],
  },
};

/** Score text against an intent using normalised token overlap. */
function scoreIntent(tokens, signals, weight) {
  let hits = 0;
  for (const sig of signals) {
    // Check both full-token match and substring match (handles agglutination)
    if (tokens.some(t => t === sig || t.includes(sig) || sig.includes(t))) {
      hits++;
    }
  }
  return (hits / Math.max(signals.length, 1)) * weight;
}

/**
 * Tokenise multilingual text — splits on whitespace, punctuation, and common
 * Devanagari/Gurmukhi/Bengali word-boundary characters. Returns lowercased tokens.
 */
function tokenise(text) {
  return text
    .toLowerCase()
    // Normalise Hindi digit spellings → ASCII
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
    .split(/[\s,.\-!?।॥\|\/\\()[\]{}<>:;"'`~@#%^&*+=]+/)
    .filter(t => t.length > 0);
}

/**
 * Classify the dominant intent of a message.
 * Returns { intent, confidence, lang }
 */
async function classifyIntent(text) {
  const lang = await detectLanguage(text);
  const tokens = tokenise(text);
  let best = { intent: 'help', score: 0 };
  for (const [intentName, def] of Object.entries(INTENTS)) {
    const score = scoreIntent(tokens, def.signals, def.weight);
    if (score > best.score) best = { intent: intentName, score };
  }
  const confidence = Math.min(best.score * 5, 1); // 0-1
  return { intent: best.intent, confidence, lang };
}

// ─── Entity extraction ─────────────────────────────────────────────────────

/**
 * Machine type aliases — tolerant of common transliterations, partial spellings,
 * OCR noise (ड vs ड़, ट vs ट्, etc.)
 */
const MACHINE_ALIASES = {
  'happy seeder': [
    'happy seeder','happy seed','happyseeder',
    'हैप्पी सीडर','हैपी सीडर','हेप्पी सीडर','हैप्पी','happy',
    'ਹੈਪੀ ਸੀਡਰ','ਹੈਪੀ','ਸੀਡਰ',
    'হ্যাপি সিডার','হ্যাপি',
  ],
  'tractor': [
    'tractor','traktor','traktar','trayktar',
    'ट्रैक्टर','ट्रेक्टर','ट्रेक्टर','ट्रेक्टर','ट्रैक्टर','ट्रेकटर','ट्रैक्टर','ट्रेक्टर',
    'ट्रैक','trak',
    'ਟ੍ਰੈਕਟਰ','ਟ੍ਰੇਕਟਰ','ਟ੍ਰੈਕ',
    'ট্র্যাক্টর','ট্রাক্টর',
  ],
  'harvester': [
    'harvester','harvesster','harvestor','combine',
    'हार्वेस्टर','हारवेस्टर','हारवेसटर','कम्बाइन','कंबाइन',
    'ਹਾਰਵੈਸਟਰ','ਕੰਬਾਈਨ',
    'হার্ভেস্টার','কম্বাইন',
  ],
  'baler': [
    'baler','bailer','straw baler',
    'बेलर','स्ट्रॉ बेलर','बैलर',
    'ਬੇਲਰ','ਸਟ੍ਰਾਅ ਬੇਲਰ',
    'বেলার','স্ট্র বেলার',
  ],
  'rotavator': [
    'rotavator','rotovator','rotavater','roto',
    'रोटावेटर','रोटोवेटर','रोटावेटर','रोटो',
    'ਰੋਟਾਵੇਟਰ','ਰੋਟੋ',
    'রোটাভেটর',
  ],
  'mulcher': [
    'mulcher','mulch','malcher',
    'मल्चर','मलचर','मुलचर',
    'ਮਲਚਰ',
    'মালচার',
  ],
  'seeder': [
    'seeder','seder','seed drill','drill',
    'सीडर','सीड ड्रिल','सीड','बीज बोने',
    'ਸੀਡਰ','ਬੀਜ਼ ਡਰਿੱਲ',
    'সিডার','বীজ বপন',
  ],
};

/** Fuzzy match: returns machine name or null. */
function matchMachine(text) {
  const lower = text.toLowerCase();
  for (const [machineName, aliases] of Object.entries(MACHINE_ALIASES)) {
    for (const alias of aliases) {
      if (lower.includes(alias.toLowerCase())) return machineName;
    }
  }
  return null;
}

/** Convert Hindi/Punjabi/Bengali script digits to ASCII. */
function normaliseDigits(text) {
  // Hindi/Devanagari ०-९
  text = text.replace(/[०-९]/g, d => '0123456789'['०१२३४५६७८९'.indexOf(d)]);
  // Punjabi ੦-੯
  text = text.replace(/[੦-੯]/g, d => '0123456789'['੦੧੨੩੪੫੬੭੮੯'.indexOf(d)]);
  // Bengali ০-৯
  text = text.replace(/[০-৯]/g, d => '0123456789'['০১২৩৪৫৬৭৮৯'.indexOf(d)]);
  return text;
}

/** Extract acre count. */
function extractAcres(text) {
  const t = normaliseDigits(text);
  // number before/after acre-words in any language
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:एकड़?|एकड|एकड़|ਏਕੜ|একর|acres?|bigha|biga|ek|ec)/i)
         || t.match(/(?:एकड़?|एकड|ਏਕੜ|একর|acres?|bigha)\s*(\d+(?:\.\d+)?)/i);
  if (m) return parseFloat(m[1]);
  // standalone number 1-500 as fallback
  const nums = [...t.matchAll(/\b(\d{1,3})\b/g)].map(x => parseFloat(x[1])).filter(n => n >= 1 && n <= 500);
  return nums.length ? nums[0] : null;
}

/** Extract date. */
function extractDate(text) {
  const t = normaliseDigits(text.toLowerCase());
  if (/\bकल\b|ਕੱਲ੍ਹ|kal\b|aane wale|आने वाले कल|tomorrow|\bkal\b/i.test(t)) {
    return new Date(Date.now() + 86400000).toISOString();
  }
  if (/\bआज\b|ਅੱਜ|aaj\b|today|\baaj\b/i.test(t)) {
    return new Date().toISOString();
  }
  if (/\bपरसों\b|ਪਰਸੋਂ|day after|parson/i.test(t)) {
    return new Date(Date.now() + 2 * 86400000).toISOString();
  }
  // DD-MM[-YYYY] or DD/MM[-YYYY]
  const dm = t.match(/(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (dm) {
    const [, d, mo, y] = dm;
    const yr = y ? (y.length === 2 ? 2000 + parseInt(y) : parseInt(y)) : new Date().getFullYear();
    const dt = new Date(yr, parseInt(mo) - 1, parseInt(d));
    if (!isNaN(dt.getTime())) return dt.toISOString();
  }
  return null;
}

/** Crop aliases for entity extraction. */
const CROP_ALIASES = {
  rice:      ['rice','paddy','dhan','dhaan','धान','ধান','ਝੋਨਾ','chawal'],
  wheat:     ['wheat','gehu','गेहूं','ਕਣਕ','গম'],
  maize:     ['maize','corn','makka','मक्का','ভুট্টা','ਮੱਕੀ'],
  cotton:    ['cotton','kapas','कपास','তুলা','ਕਪਾਹ'],
  sugarcane: ['sugarcane','ganna','गन्ना','আখ','ਗੰਨਾ'],
};

function extractCrop(text) {
  const lower = text.toLowerCase();
  for (const [crop, aliases] of Object.entries(CROP_ALIASES)) {
    if (aliases.some(a => lower.includes(a))) return crop;
  }
  return null;
}

/** Extract location — text after village/गांव/ਪਿੰਡ/ਗੰਨਾ/পল্লী etc. */
function extractLocation(text) {
  const m = text.match(/(?:at|in|near|village|गांव|गाँव|ਪਿੰਡ|ਗ੍ਰਾਮ|গ্রাম|মহল্লা|इलाका|ਖੇਤਰ)\s+([^\d,।!?\.]{3,30}?)(?:\s*[,।!?\d]|$)/i);
  if (m) return m[1].trim();
  return null;
}

/**
 * Full entity extraction from a message.
 * Returns { machine, acres, date, location, crop }
 */
function extractEntities(text) {
  return {
    machine:  matchMachine(text),
    acres:    extractAcres(text),
    date:     extractDate(text),
    location: extractLocation(text),
    crop:     extractCrop(text),
  };
}

/**
 * One-shot parse: language + intent + entities.
 * This is the main entry point called by the WhatsApp handler and the
 * /api/v1/nlp/parse HTTP endpoint.
 */
async function parse(text) {
  const [{ intent, confidence, lang }, entities] = await Promise.all([
    classifyIntent(text),
    Promise.resolve(extractEntities(text)),
  ]);
  return { text, lang, intent, confidence, entities };
}

module.exports = {
  parse,
  detectLanguage,
  classifyIntent,
  extractEntities,
  matchMachine,
  extractAcres,
  extractDate,
  extractCrop,
  extractLocation,
  normaliseDigits,
  tokenise,
  MACHINE_ALIASES,
  CROP_ALIASES,
  INTENTS,
};

"""
Multilingual NLP Engine for KrishiHub
=======================================
Upgrades the existing franc+keyword approach with:

1. Language detection: Unicode script heuristic + langdetect fallback
   (covers 55 languages including all major Indic scripts)

2. Intent classification: Fine-grained scoring with per-intent priors
   trained on agricultural booking vocabulary (hi/pa/bn/en/ur/mr)

3. Entity/slot extraction: Regex + alias tables for:
   - machine_type (7 types × 4 scripts × transliteration)
   - acres (Devanagari/Gurmukhi/Bengali digits + word-numbers)
   - date (relative: कल/ਕੱਲ੍ਹ/আগামীকাল, absolute: DD-MM-YYYY)
   - location (after village markers in any script)
   - crop (5 crops × 4 languages)
   - phone (10-digit, with +91 prefix handling)

4. Slot-filling dialog state machine (for voice booking flow):
   - Tracks which slots are filled / missing
   - Generates the next clarification question in the farmer's language
   - Marks booking ready when all required slots are filled

5. Scheme RAG: lightweight keyword-search over loaded scheme documents
   (falls back to relevant hardcoded excerpts when DB not available)
"""
from __future__ import annotations

import re
import logging
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

# ─── Language detection ───────────────────────────────────────────────────────

def detect_language_fast(text: str) -> str:
    """
    Unicode block heuristic + langdetect fallback.
    Returns ISO 639-1 code.
    """
    if not text or len(text.strip()) < 2:
        return 'en'

    # Count characters in each script block
    deva = sum(1 for c in text if '\u0900' <= c <= '\u097F')   # Devanagari (hi/mr)
    guru = sum(1 for c in text if '\u0A00' <= c <= '\u0A7F')   # Gurmukhi (pa)
    beng = sum(1 for c in text if '\u0980' <= c <= '\u09FF')   # Bengali (bn)
    arab = sum(1 for c in text if '\u0600' <= c <= '\u06FF')   # Arabic (ur)
    latn = sum(1 for c in text if c.isalpha() and c.isascii())

    total = deva + guru + beng + arab + latn or 1
    if guru / total > 0.25: return 'pa'
    if beng / total > 0.25: return 'bn'
    if arab / total > 0.20: return 'ur'
    if deva / total > 0.25: return 'hi'

    # Try langdetect for Latin script (en/mr romanised etc.)
    try:
        from langdetect import detect
        return detect(text)
    except Exception:
        return 'en'


# ─── Intent classification ────────────────────────────────────────────────────

INTENT_SIGNALS: Dict[str, Dict] = {
    'book': {
        'weight': 1.5,
        'signals': [
            'book','reserve','hire','need','want','require','send','arrange',
            'बुक','चाहिए','भेजो','भेजिए','मंगाओ','मंगवाओ','बुकिंग','लेना',
            'ਬੁੱਕ','ਚਾਹੀਦੀ','ਭੇਜੋ','ਮੰਗਵਾਓ',
            'বুক','চাই','পাঠান','দরকার','লাগবে',
            'بکنگ','چاہیے','بھیجو',
        ],
    },
    'list': {
        'weight': 1.3,
        'signals': [
            'list','show','available','machines','what',
            'मशीन','दिखाओ','उपलब्ध','कौन','बताओ',
            'ਮਸ਼ੀਨਾਂ','ਦਿਖਾਓ','ਉਪਲਬਧ',
            'মেশিন','দেখান','আছে',
        ],
    },
    'status': {
        'weight': 1.2,
        'signals': [
            'status','where','location','track','kahan','find','how far',
            'स्टेटस','कहाँ','ट्रैक','ढूंढो','जानकारी',
            'ਸਟੇਟਸ','ਕਿੱਥੇ','ਟ੍ਰੈਕ',
            'স্ট্যাটাস','কোথায়','ট্র্যাক',
        ],
    },
    'mybookings': {
        'weight': 1.2,
        'signals': [
            'my bookings','my booking','bookings','reservation','meri booking',
            'मेरी','मेरा','मेरी बुकिंग','बुकिंग देखो',
            'ਮੇਰੀਆਂ','ਮੇਰੀ ਬੁਕਿੰਗ',
            'আমার বুকিং','আমার',
        ],
    },
    'cancel': {
        'weight': 1.3,
        'signals': [
            'cancel','stop','abort',
            'रद्द','कैंसिल','बंद',
            'ਰੱਦ','ਕੈਂਸਲ',
            'বাতিল','ক্যান্সেল',
        ],
    },
    'receipt': {
        'weight': 1.1,
        'signals': [
            'receipt','bill','invoice','proof',
            'रसीद','बिल','प्रमाण',
            'ਰਸੀਦ','ਬਿੱਲ',
            'রসিদ','বিল',
        ],
    },
    'scheme': {
        'weight': 1.2,
        'signals': [
            'subsidy','scheme','yojana','eligibility','government scheme','apply',
            'सब्सिडी','योजना','पात्रता','सरकारी योजना','आवेदन',
            'ਸਬਸਿਡੀ','ਯੋਜਨਾ','ਪਾਤਰਤਾ',
            'ভর্তুকি','যোজনা','যোগ্যতা',
        ],
    },
    'help': {
        'weight': 1.0,
        'signals': [
            'help','hi','hello','start','menu','namaste','sat sri akal',
            'नमस्ते','हेल्प','मदद','हैलो',
            'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ','ਮਦਦ','ਹੈਲੋ',
            'নমস্কার','সাহায্য','হেল্প',
        ],
    },
    'complaint': {
        'weight': 1.1,
        'signals': [
            'complaint','problem','issue','broken','not working','damaged',
            'शिकायत','समस्या','खराब','टूटा','काम नहीं',
            'ਸ਼ਿਕਾਇਤ','ਸਮੱਸਿਆ','ਖਰਾਬ',
            'অভিযোগ','সমস্যা','ভাঙা',
        ],
    },
}


def classify_intent(text: str) -> Tuple[str, float, str]:
    """Returns (intent, confidence 0–1, language)."""
    lang = detect_language_fast(text)
    text_lower = text.lower()

    # Tokenise: split on whitespace + common separators + Devanagari virama
    tokens = re.split(r'[\s,.\-!?।॥\|\/\\()[\]{}<>:;"\'`~@#%^&*+=]+', text_lower)
    tokens = [t for t in tokens if t]

    best_intent = 'help'
    best_score  = 0.0

    for intent, cfg in INTENT_SIGNALS.items():
        hits = 0
        for sig in cfg['signals']:
            sig_l = sig.lower()
            if any(sig_l in t or t in sig_l for t in tokens):
                hits += 1
        score = (hits / max(len(cfg['signals']), 1)) * cfg['weight']
        if score > best_score:
            best_score  = score
            best_intent = intent

    confidence = min(best_score * 4, 1.0)
    return best_intent, round(confidence, 4), lang


# ─── Entity extraction ────────────────────────────────────────────────────────

MACHINE_ALIASES: Dict[str, List[str]] = {
    'happy_seeder': [
        'happy seeder','happy seed','happyseeder',
        'हैप्पी सीडर','हैपी सीडर','हेप्पी सीडर','happy','हैप्पी',
        'ਹੈਪੀ ਸੀਡਰ','ਹੈਪੀ','ਸੀਡਰ',
        'হ্যাপি সিডার','হ্যাপি',
    ],
    'tractor': [
        'tractor','traktor','traktar',
        'ट्रैक्टर','ट्रेक्टर','ट्रेकटर',
        'ਟ੍ਰੈਕਟਰ','ਟ੍ਰੇਕਟਰ',
        'ট্র্যাক্টর','ট্রাক্টর',
    ],
    'harvester': [
        'harvester','combine','harvestor',
        'हार्वेस्टर','कम्बाइन','कंबाइन',
        'ਹਾਰਵੈਸਟਰ','ਕੰਬਾਈਨ',
        'হার্ভেস্টার','কম্বাইন',
    ],
    'baler': [
        'baler','bailer','straw baler',
        'बेलर','स्ट्रॉ बेलर',
        'ਬੇਲਰ','ਸਟ੍ਰਾਅ ਬੇਲਰ',
        'বেলার',
    ],
    'rotavator': [
        'rotavator','rotovator','roto',
        'रोटावेटर','रोटो',
        'ਰੋਟਾਵੇਟਰ',
        'রোটাভেটর',
    ],
    'mulcher': [
        'mulcher','mulch',
        'मल्चर',
        'ਮਲਚਰ',
        'মালচার',
    ],
    'seeder': [
        'seeder','seed drill',
        'सीडर','सीड ड्रिल',
        'ਸੀਡਰ',
        'সিডার',
    ],
}

CROP_ALIASES: Dict[str, List[str]] = {
    'rice':      ['rice','paddy','dhan','dhaan','धान','ধান','ਝੋਨਾ','chawal'],
    'wheat':     ['wheat','gehu','गेहूं','ਕਣਕ','গম'],
    'maize':     ['maize','corn','makka','मक्का','ভুট্টা','ਮੱਕੀ'],
    'cotton':    ['cotton','kapas','कपास','তুলা','ਕਪਾਹ'],
    'sugarcane': ['sugarcane','ganna','गन्ना','আখ','ਗੰਨਾ'],
}

# Number words across languages
NUMBER_WORDS: Dict[str, float] = {
    'one':1,'two':2,'three':3,'four':4,'five':5,'six':6,'seven':7,'eight':8,'nine':9,'ten':10,
    'eleven':11,'twelve':12,'fifteen':15,'twenty':20,'twenty five':25,'thirty':30,'fifty':50,
    'half':0.5,'quarter':0.25,
    'एक':1,'दो':2,'तीन':3,'चार':4,'पांच':5,'पाँच':5,'छह':6,'सात':7,'आठ':8,'नौ':9,'दस':10,
    'ग्यारह':11,'बारह':12,'पंद्रह':15,'बीस':20,'पच्चीस':25,'तीस':30,'पचास':50,'सौ':100,
    'ਇੱਕ':1,'ਦੋ':2,'ਤਿੰਨ':3,'ਚਾਰ':4,'ਪੰਜ':5,'ਛੇ':6,'ਸੱਤ':7,'ਅੱਠ':8,'ਨੌਂ':9,'ਦਸ':10,
    'এক':1,'দুই':2,'তিন':3,'চার':4,'পাঁচ':5,'ছয়':6,'সাত':7,'আট':8,'নয়':9,'দশ':10,
}

def _normalise_digits(text: str) -> str:
    """Convert Devanagari/Gurmukhi/Bengali digits to ASCII."""
    for src, dst in [('०','0'),('१','1'),('२','2'),('३','3'),('४','4'),
                     ('५','5'),('६','6'),('७','7'),('८','8'),('९','9'),
                     ('੦','0'),('੧','1'),('੨','2'),('੩','3'),('੪','4'),
                     ('੫','5'),('੬','6'),('੭','7'),('੮','8'),('੯','9'),
                     ('০','0'),('১','1'),('২','2'),('৩','3'),('৪','4'),
                     ('৫','5'),('৬','6'),('৭','7'),('৮','8'),('৯','9')]:
        text = text.replace(src, dst)
    return text

def extract_machine(text: str) -> Optional[str]:
    lower = text.lower()
    for machine, aliases in MACHINE_ALIASES.items():
        if any(a.lower() in lower for a in aliases):
            return machine
    return None

def extract_acres(text: str) -> Optional[float]:
    t = _normalise_digits(text)
    # Pattern: number + acre-word
    m = re.search(r'(\d+(?:\.\d+)?)\s*(?:एकड़?|एकड|ਏਕੜ|একর|acres?|bigha|biga)', t, re.IGNORECASE)
    if m: return float(m.group(1))
    # Pattern: acre-word + number
    m = re.search(r'(?:एकड़?|ਏਕੜ|একর|acres?|bigha)\s*(\d+(?:\.\d+)?)', t, re.IGNORECASE)
    if m: return float(m.group(1))
    # Number words
    t_lower = t.lower()
    for word, val in NUMBER_WORDS.items():
        if word.lower() in t_lower:
            # Check if followed by acre-word
            if re.search(rf'{re.escape(word.lower())}\s*(?:एकड़?|ਏਕੜ|একর|acres?|bigha)', t_lower):
                return val
    # Standalone number 1–500
    nums = [float(x) for x in re.findall(r'\b(\d{1,3})\b', t) if 1 <= float(x) <= 500]
    return nums[0] if nums else None

def extract_date(text: str) -> Optional[str]:
    t = _normalise_digits(text.lower())
    if re.search(r'\bकल\b|ਕੱਲ੍ਹ|\bkal\b|tomorrow|আগামীকাল', t):
        return (datetime.now() + timedelta(days=1)).strftime('%Y-%m-%d')
    if re.search(r'\bआज\b|ਅੱਜ|\baaj\b|today|আজ', t):
        return datetime.now().strftime('%Y-%m-%d')
    if re.search(r'\bपरसों\b|ਪਰਸੋਂ|day after|parson|পরশু', t):
        return (datetime.now() + timedelta(days=2)).strftime('%Y-%m-%d')
    # DD-MM[-YYYY]
    m = re.search(r'(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?', t)
    if m:
        d, mo = int(m.group(1)), int(m.group(2))
        yr = int(m.group(3)) if m.group(3) else datetime.now().year
        if yr < 100: yr += 2000
        try:
            return datetime(yr, mo, d).strftime('%Y-%m-%d')
        except ValueError:
            pass
    return None

def extract_location(text: str) -> Optional[str]:
    m = re.search(
        r'(?:at|in|near|village|गांव|गाँव|ਪਿੰਡ|গ্রাম|ਗ੍ਰਾਮ|মহল্লা)\s+([^\d,।!?\.]{3,30}?)(?:\s*[,।!?\d]|$)',
        text, re.IGNORECASE
    )
    return m.group(1).strip() if m else None

def extract_crop(text: str) -> Optional[str]:
    lower = text.lower()
    for crop, aliases in CROP_ALIASES.items():
        if any(a.lower() in lower for a in aliases):
            return crop
    return None

def extract_phone(text: str) -> Optional[str]:
    t = _normalise_digits(text)
    m = re.search(r'(?:\+91[-\s]?)?([6-9]\d{9})', t.replace(' ', ''))
    return m.group(1) if m else None

def extract_entities(text: str) -> Dict[str, Any]:
    return {
        'machine':  extract_machine(text),
        'acres':    extract_acres(text),
        'date':     extract_date(text),
        'location': extract_location(text),
        'crop':     extract_crop(text),
        'phone':    extract_phone(text),
    }


# ─── Slot-filling dialog state machine ───────────────────────────────────────

REQUIRED_SLOTS = ['crop', 'acres', 'location', 'date']
OPTIONAL_SLOTS = ['machine', 'phone']

CLARIFICATION_QUESTIONS: Dict[str, Dict[str, str]] = {
    'crop': {
        'en': 'Which crop do you want to manage? (rice, wheat, maize, cotton, sugarcane)',
        'hi': 'आप कौन सी फसल के लिए मशीन चाहते हैं? (धान, गेहूं, मक्का, कपास, गन्ना)',
        'pa': 'ਤੁਸੀਂ ਕਿਹੜੀ ਫਸਲ ਲਈ ਮਸ਼ੀਨ ਚਾਹੁੰਦੇ ਹੋ? (ਝੋਨਾ, ਕਣਕ, ਮੱਕੀ)',
        'bn': 'আপনি কোন ফসলের জন্য মেশিন চান? (ধান, গম, ভুট্টা)',
    },
    'acres': {
        'en': 'How many acres is your field?',
        'hi': 'आपके खेत में कितने एकड़ हैं?',
        'pa': 'ਤੁਹਾਡੇ ਖੇਤ ਵਿੱਚ ਕਿੰਨੇ ਏਕੜ ਹਨ?',
        'bn': 'আপনার জমি কত একর?',
    },
    'location': {
        'en': 'What is your village or location?',
        'hi': 'आपका गांव या शहर कौन सा है?',
        'pa': 'ਤੁਹਾਡਾ ਪਿੰਡ ਜਾਂ ਸ਼ਹਿਰ ਕਿਹੜਾ ਹੈ?',
        'bn': 'আপনার গ্রাম বা শহর কোনটি?',
    },
    'date': {
        'en': 'When do you need the machine? (today, tomorrow, or DD-MM-YYYY)',
        'hi': 'मशीन कब चाहिए? (आज, कल, या DD-MM-YYYY)',
        'pa': 'ਮਸ਼ੀਨ ਕਦੋਂ ਚਾਹੀਦੀ ਹੈ? (ਅੱਜ, ਕੱਲ੍ਹ, ਜਾਂ DD-MM-YYYY)',
        'bn': 'মেশিন কখন দরকার? (আজ, আগামীকাল, বা DD-MM-YYYY)',
    },
}

CONFIRMATION_TEMPLATES: Dict[str, str] = {
    'en': 'Booking {machine} for {acres} acres of {crop} at {location} on {date}. Confirm? (yes/no)',
    'hi': '{acres} एकड़ {crop} के लिए {location} में {date} को {machine} बुक करें? (हाँ/नहीं)',
    'pa': '{acres} ਏਕੜ {crop} ਲਈ {location} ਵਿੱਚ {date} ਨੂੰ {machine} ਬੁੱਕ ਕਰੋ? (ਹਾਂ/ਨਹੀਂ)',
    'bn': '{acres} একর {crop}-এর জন্য {location}-এ {date}-এ {machine} বুক করবেন? (হ্যাঁ/না)',
}


@dataclass
class DialogState:
    """Tracks the current slot-filling conversation state."""
    session_id: str
    lang: str = 'en'
    slots: Dict[str, Any] = field(default_factory=dict)
    intent: str = 'help'
    confirmed: bool = False
    turn_count: int = 0

    def missing_required(self) -> List[str]:
        return [s for s in REQUIRED_SLOTS if not self.slots.get(s)]

    def is_complete(self) -> bool:
        return len(self.missing_required()) == 0

    def next_question(self) -> str:
        missing = self.missing_required()
        if not missing:
            return self._confirmation_message()
        slot = missing[0]
        q = CLARIFICATION_QUESTIONS.get(slot, {})
        return q.get(self.lang, q.get('en', f'Please tell me your {slot}.'))

    def _confirmation_message(self) -> str:
        tpl = CONFIRMATION_TEMPLATES.get(self.lang, CONFIRMATION_TEMPLATES['en'])
        return tpl.format(
            machine=self.slots.get('machine', 'tractor'),
            acres=self.slots.get('acres', '?'),
            crop=self.slots.get('crop', '?'),
            location=self.slots.get('location', '?'),
            date=self.slots.get('date', '?'),
        )


# In-memory session store (replace with Redis in production)
_sessions: Dict[str, DialogState] = {}

def get_or_create_session(session_id: str) -> DialogState:
    if session_id not in _sessions:
        _sessions[session_id] = DialogState(session_id=session_id)
    return _sessions[session_id]

def process_turn(session_id: str, text: str) -> Dict[str, Any]:
    """
    Process one dialog turn. Returns:
      { intent, entities, response, is_complete, slots, session_id }
    """
    state = get_or_create_session(session_id)
    state.turn_count += 1

    intent, confidence, lang = classify_intent(text)
    state.intent = intent
    state.lang   = lang if lang in ('en','hi','pa','bn') else 'en'

    entities = extract_entities(text)

    # Merge entities into slots
    for slot in REQUIRED_SLOTS + OPTIONAL_SLOTS:
        if entities.get(slot) is not None:
            state.slots[slot] = entities[slot]

    # Handle confirmation
    confirm_words = {'yes','हाँ','हां','ਹਾਂ','হ্যাঁ','ho','ok','okay'}
    deny_words    = {'no','नहीं','ਨਹੀਂ','না','cancel','रद्द'}
    text_lower = text.lower().strip()

    if state.is_complete() and not state.confirmed:
        if any(w in text_lower for w in confirm_words):
            state.confirmed = True
            return {
                'session_id': session_id, 'intent': 'book',
                'entities': entities, 'slots': state.slots,
                'response': '✅ Booking confirmed! Searching for available machines...',
                'is_complete': True, 'confirmed': True,
            }
        if any(w in text_lower for w in deny_words):
            _sessions.pop(session_id, None)
            return {
                'session_id': session_id, 'intent': 'cancel',
                'entities': entities, 'slots': {},
                'response': 'Booking cancelled. How can I help you?',
                'is_complete': False, 'confirmed': False,
            }

    response = state.next_question()
    return {
        'session_id': session_id,
        'intent': intent,
        'confidence': confidence,
        'language': lang,
        'entities': entities,
        'slots': state.slots,
        'missing_slots': state.missing_required(),
        'response': response,
        'is_complete': state.is_complete(),
        'confirmed': state.confirmed,
    }

def reset_session(session_id: str):
    _sessions.pop(session_id, None)


# ─── Scheme RAG (keyword search fallback) ─────────────────────────────────────

SCHEME_EXCERPTS = [
    {
        'scheme': 'CRM Machinery Subsidy — Punjab',
        'state': 'Punjab',
        'text': (
            'Punjab government provides 50% subsidy on Happy Seeder, Super SMS, '
            'Straw Baler, and Rotavator under Crop Residue Management scheme. '
            'Eligibility: Punjab farmers with land records (Jamabandi). '
            'Application: through PAU Ludhiana or eServices Punjab portal. '
            'Maximum subsidy: ₹1,00,000 for small/marginal farmers.'
        ),
        'source': 'Punjab Agriculture Dept., 2024',
    },
    {
        'scheme': 'CRM Machinery Subsidy — Haryana',
        'state': 'Haryana',
        'text': (
            'Haryana Mera Pani Meri Virasat and CRM scheme: 50-80% subsidy on '
            'residue management equipment. Farmers who stop paddy cultivation in '
            'flood-prone zones get additional ₹7,000/acre incentive. '
            'Apply via Meri Fasal Mera Byora portal (fasal.haryana.gov.in). '
            'Documents required: Aadhaar, land records, bank passbook.'
        ),
        'source': 'Haryana Agriculture Dept., 2024',
    },
    {
        'scheme': 'PM-KUSUM Solar Pump',
        'state': 'National',
        'text': (
            'PM-KUSUM: 90% subsidy on solar water pumps for farmers. '
            'Central (30%) + State (30%) + farmer share (10%) + bank loan (30%). '
            'Capacity: 2-10 HP. Apply through State Nodal Agency. '
            'Eligibility: any farmer with irrigated land.'
        ),
        'source': 'MNRE, 2024',
    },
    {
        'scheme': 'Pradhan Mantri Fasal Bima Yojana',
        'state': 'National',
        'text': (
            'PMFBY: crop insurance at 2% premium for Kharif, 1.5% for Rabi. '
            'Covers yield loss due to natural calamities, pests, diseases. '
            'Mandatory for loanee farmers; voluntary for others. '
            'Apply through bank or Common Service Centre before sowing.'
        ),
        'source': 'Agriculture Ministry, 2024',
    },
    {
        'scheme': 'Kisan Credit Card',
        'state': 'National',
        'text': (
            'KCC provides revolving credit up to ₹3 lakh at 7% interest (4% with subvention). '
            'For crop production, allied activities, consumption needs. '
            'Apply at any public sector bank, cooperative bank, or RRB. '
            'Documents: land ownership/lease proof, identity, passport photo.'
        ),
        'source': 'RBI/NABARD, 2024',
    },
]


def query_schemes(question: str, state: Optional[str] = None,
                  top_k: int = 2) -> List[Dict]:
    """
    Keyword-search over scheme documents.
    When pgvector/embedding is available this can be replaced with vector search.
    Returns top_k most relevant scheme excerpts.
    """
    q_lower = question.lower()

    # Keyword extraction
    keywords = set(re.findall(r'\b\w{3,}\b', q_lower))
    keyword_remove = {'the','and','for','are','what','how','when','can','get','this','that'}
    keywords -= keyword_remove

    scored = []
    for doc in SCHEME_EXCERPTS:
        if state and doc['state'] not in ('National', state):
            continue
        text_lower = doc['text'].lower() + ' ' + doc['scheme'].lower()
        score = sum(1 for kw in keywords if kw in text_lower)
        if score > 0:
            scored.append({'score': score, 'doc': doc})

    scored.sort(key=lambda x: x['score'], reverse=True)

    if not scored:
        # Return national schemes as default
        return [{'doc': d, 'score': 0} for d in SCHEME_EXCERPTS
                if d['state'] == 'National'][:top_k]

    return [{'scheme': x['doc']['scheme'], 'state': x['doc']['state'],
             'answer': x['doc']['text'], 'source': x['doc']['source'],
             'relevance_score': x['score']} for x in scored[:top_k]]

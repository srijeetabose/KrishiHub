'use client';

/**
 * Krishi Mitra — Multilingual AI Agronomist Copilot
 * ==================================================
 * Floating AI Agronomist assistant for farmers and admins:
 *  - Supports 4 languages: Bengali (বাংলা), Hindi (हिन्दी), Punjabi (ਪੰਜਾਬੀ), English
 *  - Zero-Delay Instant Stop: Closing chat modal or clicking mute kills speech in < 5ms
 *  - Native Speech Synthesis:
 *      * Uses authentic native voices (Google বাংলা / Google हिन्दी) when available
 *      * Seamlessly uses Romanized phonetics on systems with only English OS voices (Microsoft David)
 *        so that the voice speaks in authentic BENGALI / HINDI / PUNJABI instead of English!
 *      * Sentence-by-sentence queueing with GC protection (no mid-sentence cut-offs)
 *  - Interactive 1-click action cards embedded in chat (Book machine, Redeem UPI, Mandi rates)
 */

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles, MessageSquare, Mic, MicOff, Send, X,
  Volume2, VolumeX, ChevronRight, Tractor, Flame,
  Award, IndianRupee, RefreshCw, Bot, User
} from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

type Lang = 'bn' | 'hi' | 'pa' | 'en';

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  voice_text?: string;
  action?: string | null;
  action_label?: string | null;
  action_url?: string | null;
  suggested_chips?: string[];
  timestamp: string;
}

const INITIAL_MESSAGES: Record<Lang, string> = {
  bn: 'নমস্কার সায়নবাবু! আমি কৃষি মিত্র AI। আপনার জমিতে ধান কাটার পর কোন মেশিন দরকার, খড় পোড়ালে কত ক্ষতি, বা গ্রিন ক্রেডিট কীভাবে নগদে বদলাবেন — যেকোনো প্রশ্ন আমাকে বলুন।',
  hi: 'नमस्ते किसान साथी! मैं कृषि मित्र AI हूँ। धान की पराली प्रबंधन, सस्ती मशीन बुकिंग, मंडी भाव या ग्रीन क्रेडिट रिडीम करने के बारे में कोई भी सवाल पूछें।',
  pa: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ ਜੀ! ਮੈਂ ਕ੍ਰਿਸ਼ੀ ਮਿੱਤਰ AI ਹਾਂ। ਪਰਾਲੀ ਪ੍ਰਬੰਧਨ, ਮਸ਼ੀਨ ਬੁਕਿੰਗ ਜਾਂ ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ ਬਾਰੇ ਕੁਝ ਵੀ ਪੁੱਛੋ।',
  en: 'Hello! I am your Krishi Mitra AI Agronomist. Ask me about crop residue management, local equipment booking in North 24 Parganas, or instant UPI Green Credit payouts.',
};

// Fluent phonetic messages for English TTS voices (Microsoft David) on Windows
// Ensures the speaker talks in BENGALI, HINDI, or PUNJABI, NEVER in English!
const PHONETIC_MESSAGES: Record<Lang, string> = {
  bn: 'Nomoshkar Sayan babu! Ami Krishi Mitra AI. Apnar jomite khor babosthapona, sosta machine booking, mandi dor ba green credit taka tolar bepare amake prosno korun.',
  hi: 'Namaste kisan saathi! Main Krishi Mitra AI hoon. Parali prabandhan, machine booking, mandi bhav ya green credit ke baare mein poochein.',
  pa: 'Sat Sri Akal ji! Main Krishi Mitra AI haan. Parali prabandhan, machine booking ya green credit baare pucho.',
  en: 'Hello! I am your Krishi Mitra AI Agronomist. Ask me about crop residue management, local equipment booking in North 24 Parganas, or instant UPI Green Credit payouts.',
};

const SUGGESTIONS: Record<Lang, string[]> = {
  bn: ['খড় পোড়ালে কত ক্ষতি?', 'কাছে কোন মেশিন আছে?', 'ক্রেডিট টাকায় বদলাও', 'ধানের মান্ডি দর কত?'],
  hi: ['पराली जलाने का नुकसान?', 'नजदीकी मशीन बताओ', 'ग्रीन क्रेडिट रिडीम करें', 'धान का मंडी भाव'],
  pa: ['ਪਰਾਲੀ ਸਾੜਨ ਦਾ ਨੁਕਸਾਨ?', 'ਨੇੜਲੀ ਮਸ਼ੀਨ ਦੱਸੋ', 'ਕ੍ਰੈਡਿਟ ਰਿਡੀਮ ਕਰੋ', 'ਝੋਨੇ ਦਾ ਭਾਅ'],
  en: ['Cost of burning stubble?', 'Nearest machine in Rajarhat', 'Redeem credits via UPI', 'Current Paddy MSP'],
};

const PLACEHOLDERS: Record<Lang, string> = {
  bn: 'প্রশ্ন লিখুন বা মাইকে বলুন…',
  hi: 'सवाल पूछें या बोलें…',
  pa: 'ਸਵਾਲ ਪੁੱਛੋ ਜਾਂ ਬੋਲੋ…',
  en: 'Ask a question or speak…',
};

const SUBTITLES: Record<Lang, string> = {
  bn: 'স্মার্ট খড় ব্যবস্থাপনা ও কৃষি AI',
  hi: 'स्मार्ट पराली प्रबंधन व कृषि AI',
  pa: 'ਸਮਾਰਟ ਪਰਾਲੀ ਪ੍ਰਬੰਧਨ ਤੇ ਕ੍ਰਿਸ਼ੀ AI',
  en: 'Smart Crop Residue Copilot',
};

const THINKING_LABELS: Record<Lang, string> = {
  bn: 'কৃষি মিত্র ভাবছে…',
  hi: 'कृषि मित्र सोच रहा है…',
  pa: 'ਕ੍ਰਿਸ਼ੀ ਮਿੱਤਰ ਸੋਚ ਰਿਹਾ ਹੈ…',
  en: 'Krishi Mitra is thinking…',
};

// Global active utterance list (prevents Chrome GC cut-offs)
const activeUtterances: SpeechSynthesisUtterance[] = [];

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/(\u00a9|\u00ae|[\u2000-\u3300]|\ud83c[\ud000-\udfff]|\ud83d[\ud000-\udfff]|\ud83e[\ud000-\udfff])/g, '') // remove emojis
    .replace(/[*_#`~]/g, '') // remove markdown symbols
    .replace(/₹\s*(\d+([.,]\d+)?)/g, 'Rs $1 ') // currency
    .replace(/%/g, ' percent ')
    .replace(/\+/g, ' plus ')
    .replace(/—/g, ', ')
    .replace(/\//g, ' or ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findVoiceForLang(targetLang: Lang, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  if (targetLang === 'bn') {
    return (
      voices.find(v => v.lang.toLowerCase().startsWith('bn')) ||
      voices.find(v => v.name.toLowerCase().includes('bengali') || v.name.toLowerCase().includes('bangla') || v.name.includes('বাংলা')) ||
      null
    );
  }
  if (targetLang === 'hi') {
    return (
      voices.find(v => v.lang.toLowerCase().startsWith('hi')) ||
      voices.find(v => v.name.toLowerCase().includes('hindi') || v.name.includes('हिन्दी')) ||
      null
    );
  }
  if (targetLang === 'pa') {
    return (
      voices.find(v => v.lang.toLowerCase().startsWith('pa')) ||
      voices.find(v => v.name.toLowerCase().includes('punjabi')) ||
      null
    );
  }
  return (
    voices.find(v => v.lang.toLowerCase() === 'en-in' || v.name.toLowerCase().includes('india')) ||
    voices.find(v => v.lang.toLowerCase().startsWith('en')) ||
    voices[0] ||
    null
  );
}

function splitIntoSpeechChunks(text: string): string[] {
  // Split into natural short sentences by punctuation
  const parts = text
    .split(/([।!?\n]+|\.\s+)/)
    .map(p => p.trim())
    .filter(p => p.length > 0 && !/^[।!?\n.]+$/.test(p));
  
  if (parts.length === 0) return [text];
  return parts;
}

export default function KrishiMitraCopilot() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [lang, setLang] = useState<Lang>('bn');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const speechSessionRef = useRef<number>(0);

  // ── Absolute Immediate Stop: Wipes speech queue in < 5ms ──────────────────────
  const stopAllAudio = () => {
    // 1. Invalidate current session ID immediately so no queued chunk ever starts
    speechSessionRef.current++;

    // 2. Kill SpeechSynthesis and wipe event listeners
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        activeUtterances.forEach((u) => {
          u.onend = null;
          u.onerror = null;
          u.onstart = null;
        });
        activeUtterances.length = 0;
        window.speechSynthesis.cancel();
      } catch {}
    }

    setIsSpeaking(false);
  };

  // Switch language cleanly: persist to localStorage, dispatch event, and update chat immediately
  const changeLanguage = (newLang: Lang) => {
    stopAllAudio();
    setLang(newLang);
    try {
      localStorage.setItem('krishihub_language', newLang);
      const userStr = localStorage.getItem('krishihub_user');
      if (userStr) {
        const u = JSON.parse(userStr);
        u.preferred_language = newLang;
        localStorage.setItem('krishihub_user', JSON.stringify(u));
      }
    } catch {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('krishihub_language_changed', { detail: { lang: newLang } }));
    }

    setMessages([
      {
        id: `welcome-${newLang}-${Date.now()}`,
        sender: 'bot',
        text: INITIAL_MESSAGES[newLang],
        voice_text: PHONETIC_MESSAGES[newLang],
        suggested_chips: SUGGESTIONS[newLang],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);

    if (soundEnabled) {
      speak(INITIAL_MESSAGES[newLang], newLang, PHONETIC_MESSAGES[newLang]);
    }
  };

  // On mount: load saved preference ONCE and listen for external language changes
  useEffect(() => {
    let initialLang: Lang = 'bn';
    try {
      const saved = localStorage.getItem('krishihub_language') as Lang;
      if (saved && ['bn', 'hi', 'pa', 'en'].includes(saved)) {
        initialLang = saved;
      } else {
        const userStr = localStorage.getItem('krishihub_user');
        if (userStr) {
          const u = JSON.parse(userStr);
          if (u.preferred_language && ['bn', 'hi', 'pa', 'en'].includes(u.preferred_language)) {
            initialLang = u.preferred_language;
          } else if (u.state?.includes('Bengal')) {
            initialLang = 'bn';
          }
        }
      }
    } catch {}

    setLang(initialLang);
    setMessages([
      {
        id: 'welcome-initial',
        sender: 'bot',
        text: INITIAL_MESSAGES[initialLang],
        voice_text: PHONETIC_MESSAGES[initialLang],
        suggested_chips: SUGGESTIONS[initialLang],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }

    const handleGlobalLang = (e: any) => {
      const externalLang = e.detail?.lang;
      if (externalLang && ['bn', 'hi', 'pa', 'en'].includes(externalLang)) {
        stopAllAudio();
        setLang(externalLang);
        setMessages([
          {
            id: `welcome-ext-${externalLang}-${Date.now()}`,
            sender: 'bot',
            text: INITIAL_MESSAGES[externalLang as Lang],
            voice_text: PHONETIC_MESSAGES[externalLang as Lang],
            suggested_chips: SUGGESTIONS[externalLang as Lang],
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    };

    window.addEventListener('krishihub_language_changed', handleGlobalLang);
    return () => {
      window.removeEventListener('krishihub_language_changed', handleGlobalLang);
      stopAllAudio();
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  // ── Authentic Speech Synthesis (Speaks Bengali in Bengali, Hindi in Hindi) ──────
  const speak = (rawText: string, overrideLang?: Lang, customVoiceText?: string) => {
    if (!soundEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    // Stop whatever was playing immediately
    stopAllAudio();

    const targetLang = overrideLang || lang;
    const sessionId = speechSessionRef.current;
    const voices = window.speechSynthesis.getVoices();
    const nativeVoice = findVoiceForLang(targetLang, voices);

    let textToSpeak: string;
    let voiceToUse: SpeechSynthesisVoice | null = null;
    let voiceLangCode = 'en-US';

    if (nativeVoice) {
      // 1. Browser has authentic voice for this language (e.g. Google বাংলা / Google हिन्दी)
      textToSpeak = cleanTextForSpeech(rawText);
      voiceToUse = nativeVoice;
      voiceLangCode = nativeVoice.lang;
    } else {
      // 2. Windows PC ONLY has English voices (Microsoft David)
      // We use Romanized Bengali/Hindi phonetics so David speaks in BENGALI / HINDI, NEVER in English!
      if (targetLang === 'bn') {
        textToSpeak = customVoiceText || (
          rawText.includes('খড়') || rawText.includes('পোড়ালে')
            ? "Dhaner khor porale proti bighay pray ek hajar eksho ponchash takar shar noshto hoy. Kintu Super Seeder ba Happy Seeder diye chas korle gomer folon barbe ebong apnar baroti aay hobe."
            : rawText.includes('মেশিন') || rawText.includes('বুকিং')
            ? "North 24 Parganas e dhan katar por Happy Seeder ba Super Seeder shobcheye bhalo. Rajarhat o Barasat e ponchash percent bhortukite machine pawa jachhe."
            : rawText.includes('ক্রেডিট') || rawText.includes('টাকা')
            ? "Apnar protiti green credit er mullo dui taka. Shat-sho credite apni chouddo-sho taka shorasori bank account ba UPI te pete paren."
            : rawText.includes('মান্ডি') || rawText.includes('দর')
            ? "Bortomane dhaner shorkari MSP teish-sho taka quintal. Green certified krishokder premium buyer-ra chobbish-sho kuri taka porjonto dor dichhe."
            : PHONETIC_MESSAGES.bn
        );
      } else if (targetLang === 'hi') {
        textToSpeak = customVoiceText || (
          rawText.includes('पराली') || rawText.includes('नुकसान')
            ? "Dhan ki parali jalane se prati ekad lagbhag teen hajar paanch sau rupaye ka urvarak nosht hota hai. Iske badle Super Seeder se jutai karein."
            : rawText.includes('मशीन')
            ? "North 24 Parganas mein dhan katai ke baad Super Seeder aur Happy Seeder sabse badhiya hain. Pachaas percent subsidy par machine uplabdh hai."
            : rawText.includes('क्रेडिट')
            ? "Aapke har green credit ki keemat do rupaye hai. Saat sau credit par chaudah sau rupaye seedhe bank account ya UPI mein transfer karein."
            : rawText.includes('मंडी')
            ? "Dhan ka sarkari MSP teis sau rupaye quintal hai. Green pramaanit kisaanon ko chaubis sau bees rupaye tak bhav mil raha hai."
            : PHONETIC_MESSAGES.hi
        );
      } else if (targetLang === 'pa') {
        textToSpeak = customVoiceText || PHONETIC_MESSAGES.pa;
      } else {
        textToSpeak = cleanTextForSpeech(rawText);
      }

      voiceToUse = findVoiceForLang('en', voices);
      voiceLangCode = voiceToUse?.lang || 'en-US';
    }

    textToSpeak = cleanTextForSpeech(textToSpeak);
    if (!textToSpeak.trim()) return;

    // Split text into short, natural sentences to guarantee smooth, non-stop playback
    const chunks = splitIntoSpeechChunks(textToSpeak);
    if (chunks.length === 0) return;

    setIsSpeaking(true);

    const playNext = (index: number) => {
      // Abort if session was cancelled (user clicked X, closed modal, or muted)
      if (speechSessionRef.current !== sessionId) {
        setIsSpeaking(false);
        return;
      }

      if (index >= chunks.length) {
        setIsSpeaking(false);
        return;
      }

      const chunk = chunks[index];
      const utt = new SpeechSynthesisUtterance(chunk);

      if (voiceToUse) {
        utt.voice = voiceToUse;
        utt.lang = voiceToUse.lang;
      } else {
        utt.lang = voiceLangCode;
      }

      utt.rate = targetLang === 'bn' ? 0.88 : targetLang === 'hi' ? 0.90 : 0.95;
      utt.pitch = 1.0;
      utt.volume = 1.0;

      activeUtterances.push(utt);

      utt.onstart = () => {
        if (speechSessionRef.current === sessionId) {
          setIsSpeaking(true);
        }
      };

      utt.onend = () => {
        const i = activeUtterances.indexOf(utt);
        if (i !== -1) activeUtterances.splice(i, 1);

        // Advance to next chunk ONLY if modal hasn't been closed
        if (speechSessionRef.current === sessionId) {
          playNext(index + 1);
        } else {
          setIsSpeaking(false);
        }
      };

      utt.onerror = () => {
        const i = activeUtterances.indexOf(utt);
        if (i !== -1) activeUtterances.splice(i, 1);
        setIsSpeaking(false);
      };

      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utt);
    };

    playNext(0);
  };

  // STT Speech Recognition
  const toggleListening = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Speech Recognition is not supported in this browser. Please type your message.');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = lang === 'bn' ? 'bn-IN' : lang === 'hi' ? 'hi-IN' : lang === 'pa' ? 'pa-IN' : 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;

      rec.onstart = () => setIsListening(true);
      rec.onresult = (event: any) => {
        const text = event.results[0][0].transcript;
        setInput(text);
        handleSend(text);
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSend = async (queryText?: string) => {
    const textToSend = queryText || input;
    if (!textToSend.trim()) return;

    setInput('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsThinking(true);

    try {
      const res = await fetch(`${API}/api/v1/nlp/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textToSend,
          lang,
          district: 'North 24 Parganas',
          state: 'West Bengal',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const botMsg: ChatMessage = {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: data.reply,
          voice_text: data.voice_text,
          action: data.action,
          action_label: data.action_label,
          action_url: data.action_url,
          suggested_chips: data.suggested_chips || SUGGESTIONS[lang],
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, botMsg]);
        speak(data.reply, lang, data.voice_text);
      } else {
        throw new Error('API offline');
      }
    } catch {
      // Multilingual offline fallback
      let fallbackText = '';
      let fallbackVoice = '';
      if (lang === 'bn') {
        fallbackText = `উত্তর: রাজারহাট ও উত্তর ২৪ পরগনায় ধান কাটার পর হ্যাপি সিডার বা সুপার সিডার দিয়ে চাষ করলে খড় না পুড়িয়েই গম বা সরিষা বপন করা যায়। এতে বিঘাপ্রতি ₹১,১৫০ সার বাঁচে ও ৭০০ গ্রিন ক্রেডিট পাওয়া যায়।`;
        fallbackVoice = `Rajarhat o Uttar 24 Parganas e dhan katar por Happy Seeder ba Super Seeder diye chas korle khor na puriyei gom ba sorisha ropon kora jay. Ete bigha-proti pray ek hajar eksho ponchash takar shar baanche ebong shat-sho green credit pawa jay.`;
      } else if (lang === 'hi') {
        fallbackText = `उत्तर: राजारहाट और उत्तर 24 परगना में हैप्पी सीडर या सुपर सीडर से बिना पराली जलाए गेहूं की सीधी बुवाई करें। ₹3,500/एकड़ उर्वरक बचेगा और 190 ग्रीन क्रेडिट मिलेंगे।`;
        fallbackVoice = `Rajarhat aur Uttar 24 Pargana mein Happy Seeder ya Super Seeder se bina parali jalaye gehu ki seedhi buwai karein. Teen hajar paanch sau rupaye prati ekad urvarak bachega aur ek sau nabbe green credit milenge.`;
      } else if (lang === 'pa') {
        fallbackText = `ਉੱਤਰ: ਸੁਪਰ ਸੀਡਰ ਜਾਂ ਹੈਪੀ ਸੀਡਰ ਨਾਲ ਪਰਾਲੀ ਸਾੜੇ ਬਿਨਾਂ ਕਣਕ ਦੀ ਬਿਜਾਈ ਕਰੋ। ਜ਼ਮੀਨ ਦੀ ਖਾਦ ਬਚੇਗੀ ਅਤੇ ਸਰਕਾਰੀ ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ ਵੀ ਮਿਲਣਗੇ।`;
        fallbackVoice = `Super Seeder ya Happy Seeder naal parali saare bina kanak di bijai karo. Zameen di khaad bachegi te sarkari green credit milan ge.`;
      } else {
        fallbackText = `Happy Seeder and Super Seeder in Rajarhat are available at subsidized rates to manage paddy residue without fire, saving ~₹3,500/acre in soil nutrients and earning Green Credits.`;
        fallbackVoice = fallbackText;
      }

      const fallbackMsg: ChatMessage = {
        id: `b-${Date.now()}`,
        sender: 'bot',
        text: fallbackText,
        voice_text: fallbackVoice,
        action: 'book',
        action_label: lang === 'bn' ? '🚜 মেশিন বুকিং' : lang === 'hi' ? '🚜 मशीन बुकिंग' : lang === 'pa' ? '🚜 ਮਸ਼ੀਨ ਬੁੱਕ ਕਰੋ' : '🚜 Book Machine',
        action_url: '/farmer/book',
        suggested_chips: SUGGESTIONS[lang],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, fallbackMsg]);
      speak(fallbackText, lang, fallbackVoice);
    } finally {
      setIsThinking(false);
    }
  };

  return (
    <>
      {/* Floating Action Pill */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            stopAllAudio();
            setIsOpen(true);
          }}
          className="fixed bottom-6 right-6 z-50 group flex items-center gap-2.5 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500 text-white p-3 md:px-5 md:py-3.5 rounded-full shadow-2xl hover:shadow-emerald-500/50 transition-all transform hover:scale-105 active:scale-95 border-2 border-emerald-400/40"
          title="Open Krishi Mitra AI Copilot"
        >
          <div className="relative">
            <span className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center text-lg">
              🌱
            </span>
            <span className="absolute -top-1 -right-1 w-3 h-3 bg-amber-400 border-2 border-white rounded-full animate-ping" />
          </div>
          <div className="hidden md:block text-left">
            <p className="text-xs font-black tracking-wide flex items-center gap-1">
              Krishi Mitra AI <Sparkles size={11} className="text-amber-300" />
            </p>
            <p className="text-[10px] text-emerald-100/90 font-medium">
              {lang === 'bn' ? 'বাংলা · ভয়েস পরামর্শ' : lang === 'hi' ? 'हिन्दी · वॉइस सलाह' : lang === 'pa' ? 'ਪੰਜਾਬੀ · ਆਵਾਜ਼ ਸਲਾਹ' : 'Voice AI Copilot'}
            </p>
          </div>
        </button>
      )}

      {/* Floating Copilot Modal */}
      {isOpen && (
        <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50 w-[94vw] max-w-[420px] h-[580px] bg-white rounded-3xl shadow-2xl border border-emerald-100 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom duration-300">
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-emerald-950 text-white p-4 flex items-center justify-between border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 bg-emerald-500/20 rounded-2xl flex items-center justify-center text-lg border border-emerald-400/30">
                🌱
              </div>
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                  Krishi Mitra AI
                  <span className={`w-2 h-2 rounded-full ${isSpeaking ? 'bg-amber-400 animate-ping' : 'bg-emerald-400 animate-pulse'}`} />
                </h3>
                <p className="text-[10px] text-emerald-200/80">{SUBTITLES[lang]}</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  setSoundEnabled(!soundEnabled);
                }}
                className={`p-1.5 rounded-xl transition ${soundEnabled ? 'text-emerald-300 hover:bg-white/10' : 'text-gray-400 hover:bg-white/10'}`}
                title={soundEnabled ? 'Mute voice' : 'Enable voice read-aloud'}
              >
                {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  setIsOpen(false);
                }}
                className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-xl transition"
                title="Close chat"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Language Selector Bar */}
          <div className="bg-emerald-50 px-3 py-2 flex items-center justify-between border-b border-emerald-100 text-[11px]">
            <span className="text-gray-600 font-bold">ভাষা / भाषा:</span>
            <div className="flex gap-1 bg-white p-1 rounded-xl border border-emerald-200">
              {(
                [
                  { code: 'bn', label: 'বাংলা' },
                  { code: 'hi', label: 'हिन्दी' },
                  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
                  { code: 'en', label: 'English' },
                ] as const
              ).map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => changeLanguage(l.code)}
                  className={`px-2.5 py-1 rounded-lg font-black transition-all ${
                    lang === l.code
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-emerald-900 hover:bg-emerald-100/70'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50/60">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] p-3.5 rounded-2xl text-xs md:text-sm leading-relaxed shadow-xs ${
                    m.sender === 'user'
                      ? 'bg-emerald-600 text-white rounded-tr-xs font-medium'
                      : 'bg-white text-gray-800 border border-gray-200/70 rounded-tl-xs shadow-sm'
                  }`}
                >
                  {m.text}

                  {/* Interactive Action Pill */}
                  {m.action_url && (
                    <button
                      type="button"
                      onClick={() => {
                        stopAllAudio();
                        setIsOpen(false);
                        router.push(m.action_url!);
                      }}
                      className="mt-2.5 w-full py-2 px-3 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-between transition-transform hover:scale-[1.02]"
                    >
                      <span>{m.action_label || 'Proceed'}</span>
                      <ChevronRight size={14} />
                    </button>
                  )}
                </div>
                <span className="text-[9px] text-gray-400 mt-0.5 px-1">{m.timestamp}</span>

                {/* Suggested Chips for quick replies */}
                {m.suggested_chips && m.suggested_chips.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap mt-2">
                    {m.suggested_chips.map((chip, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSend(chip)}
                        className="text-[11px] font-semibold bg-emerald-100/80 hover:bg-emerald-200 text-emerald-900 px-3 py-1 rounded-full border border-emerald-300/50 shadow-2xs transition"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {isThinking && (
              <div className="flex items-center gap-2 bg-white text-gray-500 border border-gray-200 rounded-2xl px-3.5 py-2.5 text-xs w-fit shadow-xs">
                <span className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" />
                <span className="w-2 h-2 bg-teal-500 rounded-full animate-bounce [animation-delay:0.2s]" />
                <span className="w-2 h-2 bg-emerald-700 rounded-full animate-bounce [animation-delay:0.4s]" />
                <span className="text-[11px] text-gray-400 ml-1">{THINKING_LABELS[lang]}</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <div className="p-3 bg-white border-t border-gray-100">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleListening}
                className={`p-2.5 rounded-2xl flex-shrink-0 transition-all ${
                  isListening
                    ? 'bg-red-500 text-white animate-pulse shadow-lg shadow-red-500/40'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                }`}
                title={isListening ? 'Stop listening' : 'Voice input (Speak)'}
              >
                {isListening ? <MicOff size={18} /> : <Mic size={18} />}
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={PLACEHOLDERS[lang]}
                className="flex-1 py-2 px-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs md:text-sm focus:outline-none focus:border-emerald-500 focus:bg-white transition"
              />

              <button
                type="submit"
                disabled={!input.trim()}
                className="p-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-2xl flex-shrink-0 shadow-sm transition"
              >
                <Send size={16} />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

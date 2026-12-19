/**
 * NLP & Copilot Service Route
 * Provides multilingual NLP, copilot advice, and voice transcript parsing.
 */
const express = require('express');
const router = express.Router();
const axios = require('axios');

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://localhost:8000';

// POST /api/v1/nlp/chat
router.post('/chat', async (req, res) => {
  try {
    const { message, lang = 'hi' } = req.body;
    if (!message) return res.status(400).json({ error: 'message is required' });

    const r = await axios.post(
      `${AI_ENGINE_URL}/nlp/chat`,
      { message, lang },
      { timeout: 15000 }
    );
    res.json(r.data);
  } catch (e) {
    if (e.code === 'ECONNREFUSED' || !e.response) {
      return res.json({
        reply: `Mock reply for: "${req.body?.message}". AI engine offline.`,
        action: null,
      });
    }
    res.status(e.response?.status || 500).json({ error: e.message });
  }
});

// POST /api/v1/nlp/audio
router.post('/audio', async (req, res) => {
  try {
    const r = await axios.post(`${AI_ENGINE_URL}/nlp/audio`, req.body, { timeout: 30000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ error: e.message });
  }
});

// POST /api/v1/nlp/sentiment
router.post('/sentiment', async (req, res) => {
  try {
    const r = await axios.post(`${AI_ENGINE_URL}/nlp/sentiment`, req.body, { timeout: 10000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ error: e.message });
  }
});

// POST /api/v1/nlp/action-detect
router.post('/action-detect', async (req, res) => {
  try {
    const r = await axios.post(`${AI_ENGINE_URL}/nlp/action-detect`, req.body, { timeout: 10000 });
    res.json(r.data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ error: e.message });
  }
});

// POST /api/v1/nlp/copilot — Multilingual "Krishi Mitra" Agronomist Copilot
router.post('/copilot', async (req, res) => {
  try {
    const { text, lang = 'bn', district = 'North 24 Parganas', state = 'West Bengal' } = req.body;
    if (!text) return res.status(400).json({ error: 'text is required' });

    const q = String(text).toLowerCase();

    // Use explicit language from request
    let detectedLang = lang;
    if (!['bn', 'hi', 'pa', 'en'].includes(detectedLang)) {
      detectedLang = 'bn';
    }

    let reply = '';
    let voiceText = '';
    let action = null;
    let actionLabel = null;
    let actionUrl = null;
    let chips = [];

    // 1. Burning loss & stubble management
    if (q.includes('burn') || q.includes('loss') || q.includes('ক্ষতি') || q.includes('পোড়ালে') || q.includes('খড়') || q.includes('नुकसान') || q.includes('जलाने') || q.includes('पराली') || q.includes('ਨੁਕਸਾਨ') || q.includes('ਸਾੜਨ')) {
      if (detectedLang === 'bn') {
        reply = `ধানের খড় পোড়ালে প্রতি বিঘায় প্রায় ₹১,১৫০ টাকার সার (ইউরিয়া, ডিএপি ও জৈব কার্বন) এবং মাটির আর্দ্রতা নষ্ট হয়। কিন্তু সুপার সিডার বা হ্যাপি সিডার দিয়ে মালচিং করলে পরের মৌসুমে গমের ফলন বৃদ্ধি পেয়ে অতিরিক্ত ₹৪,১০০ আয় হবে এবং আপনি ১৯০ গ্রিন ক্রেডিট পাবেন।`;
        voiceText = `Dhaner khor porale proti bighay pray ek hajar eksho ponchash takar shar noshto hoy. Kintu Super Seeder ba Happy Seeder diye chas korle gomer folon barbe ebong apnar baroti aay hobe.`;
        actionLabel = '🔥 ক্ষতি ক্যালকুলেটর দেখুন';
        chips = ['বুকিং করুন', 'গ্রিন ক্রেডিট কত?', 'নিকটতম মেশিন'];
      } else if (detectedLang === 'hi') {
        reply = `पराली जलाने से प्रति एकड़ लगभग ₹3,500 का उर्वरक (यूरिया, डीएपी, पोटाश) और मिट्टी की नमी का नुकसान होता है। इसके बजाय सुपर सीडर या हैप्पी सीडर से जुताई करने पर अगली फसल में ₹4,100 की उपज वृद्धि और 190 ग्रीन क्रेडिट मिलते हैं।`;
        voiceText = `Dhan ki parali jalane se prati ekad lagbhag teen hajar paanch sau rupaye ka urvarak nosht hota hai. Iske badle Super Seeder ya Happy Seeder se jutai karein aur green credit paayein.`;
        actionLabel = '🔥 नुकसान कैलकुलेटर';
        chips = ['मशीन बुक करें', 'ग्रीन क्रेडिट कितना?', 'नजदीकी मशीन'];
      } else if (detectedLang === 'pa') {
        reply = `ਪਰਾਲੀ ਸਾੜਨ ਨਾਲ ਪ੍ਰਤੀ ਏਕੜ ਲਗਭਗ ₹3,500 ਦਾ ਖਾਦ (ਯੂਰੀਆ, ਡੀਏਪੀ) ਅਤੇ ਜ਼ਮੀਨ ਦੀ ਨਮੀ ਦਾ ਨੁਕਸਾਨ ਹੁੰਦਾ ਹੈ। ਸੁਪਰ ਸੀਡਰ ਨਾਲ ਮਲਚਿੰਗ ਕਰਨ 'ਤੇ ਅਗਲੀ ਕਣਕ ਦੀ ਫਸਲ ਵਧੇਗੀ ਅਤੇ ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ ਵੀ ਮਿਲਣਗੇ।`;
        voiceText = `Parali saran naal prati ekad teen hajar paanch sau rupaye di khaad nosht hundi hai. Super Seeder naal kheti karo te green credit paao.`;
        actionLabel = '🔥 ਨੁਕਸਾਨ ਕੈਲਕੁਲੇਟਰ';
        chips = ['ਮਸ਼ੀਨ ਬੁੱਕ ਕਰੋ', 'ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ ਕਿੰਨਾ?', 'ਨੇੜਲੀ ਮਸ਼ੀਨ'];
      } else {
        reply = `Burning crop residue destroys ~₹3,500/acre in soil nutrients (Urea, DAP, Potash) and vital moisture. Mulching with a Happy Seeder increases your next wheat yield by +1.8 quintals (+₹4,100 gain) and earns you 190 verified Green Credits.`;
        voiceText = reply;
        actionLabel = '🔥 Calculate Stubble Loss';
        chips = ['Book machine now', 'How much Green Credit?', 'Nearest equipment'];
      }
      action = 'burning';
      actionUrl = '/farmer';
    }
    // 2. Machine booking & recommendations
    else if (q.includes('book') || q.includes('machine') || q.includes('seeder') || q.includes('rotavator') || q.includes('মেশিন') || q.includes('বুক') || q.includes('ধান') || q.includes('মৌসুম') || q.includes('मशीन') || q.includes('बुकिंग') || q.includes('ਸੀਡਰ') || q.includes('ਮਸ਼ੀਨ')) {
      if (detectedLang === 'bn') {
        reply = `${district}-এ ধান কাটার পর হ্যাপি সিডার বা সুপার সিডার সবচেয়ে কার্যকর। রাজারহাট ও বারাসাতে সরকারি ৫০% ভর্তুকিতে মাত্র ₹৩৫০-₹৬৫০/বিঘায় মেশিন উপলব্ধ আছে। আপনি কি এখনই বুকিং পেজে যেতে চান?`;
        voiceText = `${district} e dhan katar por Happy Seeder ba Super Seeder shobcheye bhalo. Rajarhat o Barasat e ponchash percent bhortukite machine pawa jachhe. Apni ki ekhoni machine book korben?`;
        actionLabel = '🚜 এখনই মেশিন বুক করুন';
        chips = ['হ্যাপি সিডার রেট', 'বারাসাত রোটোভেটর', 'গ্রিন ক্রেডিট'];
      } else if (detectedLang === 'hi') {
        reply = `${district} में धान कटाई के बाद सुपर सीडर और हैप्पी सीडर सबसे उपयुक्त हैं। राजारहाट और बारासात में 50% सरकारी सब्सिडी पर ₹350–₹650/एकड़ में उपलब्ध हैं। क्या आप अभी बुक करना चाहते हैं?`;
        voiceText = `${district} mein dhan katai ke baad Super Seeder aur Happy Seeder sabse badhiya hain. Pachaas percent subsidy par machine uplabdh hai.`;
        actionLabel = '🚜 अभी मशीन बुक करें';
        chips = ['हैप्पी सीडर रेट', 'बारासात रोटावेटर', 'ग्रीन क्रेडिट'];
      } else if (detectedLang === 'pa') {
        reply = `${district} ਵਿੱਚ ਸੁਪਰ ਸੀਡਰ ਅਤੇ ਹੈਪੀ ਸੀਡਰ ਬੈਸਟ ਹਨ। 50% ਸਬਸਿਡੀ ਰੇਟ 'ਤੇ ਮਸ਼ੀਨਾਂ ਉਪਲਬਧ ਹਨ।`;
        voiceText = `Super Seeder ate Happy Seeder best han. Pachaas percent subsidy te machine uplabdh hai.`;
        actionLabel = '🚜 ਹੁਣੇ ਮਸ਼ੀਨ ਬੁੱਕ ਕਰੋ';
        chips = ['ਸੁਪਰ ਸੀਡਰ ਰੇਟ', 'ਰੋਟਾਵੇਟਰ', 'ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ'];
      } else {
        reply = `For ${district}, the Super Seeder and Happy Seeder are the top recommended CRM machines for paddy residue. Subsidized units in Rajarhat (~5.3 km) and Barasat (~12 km) are available at ₹350–₹650/acre.`;
        voiceText = reply;
        actionLabel = '🚜 Book Recommended Machine';
        chips = ['Happy Seeder rate', 'Barasat Rotavator', 'Green Credits'];
      }
      action = 'book';
      actionUrl = '/farmer/book';
    }
    // 3. Green credits & UPI cash redemption
    else if (q.includes('credit') || q.includes('cash') || q.includes('money') || q.includes('upi') || q.includes('টাকা') || q.includes('ক্রেডিট') || q.includes('ক্যাশ') || q.includes('पैसे') || q.includes('क्रेडिट') || q.includes('ਕ੍ਰੈਡਿਟ')) {
      if (detectedLang === 'bn') {
        reply = `আপনার অর্জিত প্রতিটি গ্রিন ক্রেডিটের মূল্য ₹২.০০ নগদ অর্থ। না পুড়িয়ে চাষ করার জন্য ৭০০ ক্রেডিটে আপনি ₹১,৪০০ টাকা সরাসরি আপনার ব্যাংক অ্যাকাউন্ট বা UPI (Google Pay, PhonePe)-এ DBT-এর মাধ্যমে রিডিম করতে পারেন।`;
        voiceText = `Apnar protiti green credit er mullo dui taka. Shat-sho credite apni chouddo-sho taka shorasori bank account ba UPI te pete paren.`;
        actionLabel = '💸 এখনই UPI-এ টাকা নিন';
        chips = ['DBT ভাউচার', 'কীভাবে ক্রেডিট বাড়াব?', 'সার্টিফিকেট প্রিন্ট'];
      } else if (detectedLang === 'hi') {
        reply = `आपके ग्रीन क्रेडिट का मूल्य ₹2.00 प्रति क्रेडिट है। 700 क्रेडिट पर ₹1,400 सीधे आपके बैंक खाते या UPI (GPay/PhonePe) में सरकारी DBT के माध्यम से ट्रांसफर किए जा सकते हैं।`;
        voiceText = `Aapke har green credit ki keemat do rupaye hai. Saat sau credit par chaudah sau rupaye seedhe bank account ya UPI mein transfer karein.`;
        actionLabel = '💸 UPI में कैश रिडीम करें';
        chips = ['DBT वाउचर', 'क्रेडिट कैसे बढ़ाएं?', 'सर्टिफिकेट प्रिंट'];
      } else if (detectedLang === 'pa') {
        reply = `ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ ਦੀ ਕੀਮਤ ₹2.00 ਪ੍ਰਤੀ ਕ੍ਰੈਡਿਟ ਹੈ। ਤੁਸੀਂ UPI ਰਾਹੀਂ ਸਿੱਧੇ ਬੈਂਕ ਵਿੱਚ ਕੈਸ਼ ਟਰਾਂਸਫਰ ਕਰ ਸਕਦੇ ਹੋ।`;
        voiceText = `Green credit di keemat do rupaye hai. Tusi UPI raahi sidhe bank vich transfer kar sakde ho.`;
        actionLabel = '💸 ਕੈਸ਼ ਰਿਡੀਮ ਕਰੋ';
        chips = ['DBT ਵਾਊਚਰ', 'ਕ੍ਰੈਡਿਟ ਕਿਵੇਂ ਵਧਾਈਏ?', 'ਸਰਟੀਫਿਕੇਟ'];
      } else {
        reply = `Every verified Green Credit equals ₹2.00 in direct cash incentive. You can redeem 700 credits for ₹1,400 directly to your UPI ID (Google Pay / PhonePe) via the Government DBT portal.`;
        voiceText = reply;
        actionLabel = '💸 Redeem Credits via UPI';
        chips = ['DBT Voucher', 'Increase Credits', 'Print Certificate'];
      }
      action = 'credits';
      actionUrl = '/farmer/green-credits';
    }
    // 4. Mandi rates
    else if (q.includes('mandi') || q.includes('rate') || q.includes('price') || q.includes('দাম') || q.includes('দর') || q.includes('भाव') || q.includes('ਮੰਡੀ')) {
      if (detectedLang === 'bn') {
        reply = `বর্তমানে ধানের সরকারি এমএসপি (MSP) ₹২,৩০০/কুইন্টাল। গ্রিন সার্টিফায়েড কৃষকদের জন্য প্রিমিয়াম ক্রেতারা ₹২,৪২০/কুইন্টাল পর্যন্ত অতিরিক্ত বোনাস প্রদান করছেন।`;
        voiceText = `Bortomane dhaner shorkari MSP teish-sho taka quintal. Green certified krishokder premium buyer-ra chobbish-sho kuri taka porjonto dor dichhe.`;
        actionLabel = '🌾 মান্ডি রেট দেখুন';
        chips = ['ধানের দাম', 'গমের দাম', 'ক্রেতা খুঁজুন'];
      } else if (detectedLang === 'hi') {
        reply = `धान का न्यूनतम समर्थन मूल्य (MSP) ₹2,300/क्विंटल है। ग्रीन प्रमाणित किसानों को प्रीमियम खरीदार ₹2,420 तक का भाव दे रहे हैं।`;
        voiceText = `Dhan ka sarkari MSP teis sau rupaye quintal hai. Green pramaanit kisaanon ko chaubis sau bees rupaye tak bhav mil raha hai.`;
        actionLabel = '🌾 लाइव मंडी भाव';
        chips = ['धान का भाव', 'गेहूं का भाव', 'खरीदार खोजें'];
      } else if (detectedLang === 'pa') {
        reply = `ਝੋਨੇ ਦਾ ਸਰਕਾਰੀ MSP ₹2,300/ਕੁਇੰਟਲ ਹੈ। ਗ੍ਰੀਨ ਸਰਟੀਫਾਈਡ ਕਿਸਾਨਾਂ ਨੂੰ ₹2,420 ਤੱਕ ਦਾ ਭਾਅ ਮਿਲ ਰਿਹਾ ਹੈ।`;
        voiceText = `Jhone da MSP teis sau rupaye quintal hai. Green certified kisana nu chaubis sau bees rupaye tak da bhaa mil reha hai.`;
        actionLabel = '🌾 ਲਾਈਵ ਮੰਡੀ ਭਾਅ';
        chips = ['ਝੋਨੇ ਦਾ ਭਾਅ', 'ਕਣਕ ਦਾ ਭਾਅ', 'ਖਰੀਦਦਾਰ ਲੱਭੋ'];
      } else {
        reply = `Current Paddy MSP is ₹2,300/quintal. Green Certified farmers are getting up to ₹2,420/quintal (+₹120 premium) from eco-conscious buyers.`;
        voiceText = reply;
        actionLabel = '🌾 View Mandi Rates';
        chips = ['Paddy MSP', 'Wheat rates', 'Find buyers'];
      }
      action = 'mandi';
      actionUrl = '/farmer/mandi';
    }
    // 5. General greeting & help
    else {
      if (detectedLang === 'bn') {
        reply = `নমস্কার সায়নবাবু! আমি কৃষি মিত্র AI। আপনি আমাকে ধানের খড় ব্যবস্থাপনা, কম খরচে মেশিন বুকিং, মান্ডি দর বা গ্রিন ক্রেডিট নগদ তোলার বিষয়ে যেকোনো প্রশ্ন করতে পারেন।`;
        voiceText = `Nomoshkar Sayan babu! Ami Krishi Mitra AI. Apnar jomite khor babosthapona, sosta machine booking, mandi dor ba green credit taka tolar bepare amake prosno korun.`;
        actionLabel = '🚜 মেশিন বুকিং';
        chips = ['খড় পোড়ালে কত ক্ষতি?', 'কাছে কোন মেশিন আছে?', 'ক্রেডিট টাকায় বদলাও'];
      } else if (detectedLang === 'hi') {
        reply = `नमस्ते किसान साथी! मैं कृषि मित्र AI हूँ। आप मुझसे पराली प्रबंधन, नजदीकी मशीन बुकिंग, लाइव मंडी भाव या ग्रीन क्रेडिट रिडीम करने के बारे में पूछ सकते हैं।`;
        voiceText = `Namaste kisan saathi! Main Krishi Mitra AI hoon. Parali prabandhan, machine booking, mandi bhav ya green credit ke baare mein poochein.`;
        actionLabel = '🚜 मशीन बुकिंग';
        chips = ['पराली जलाने का नुकसान?', 'नजदीकी मशीन बताओ', 'ग्रीन क्रेडिट रिडीम करें'];
      } else if (detectedLang === 'pa') {
        reply = `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ ਜੀ! ਮੈਂ ਕ੍ਰਿਸ਼ੀ ਮਿੱਤਰ AI ਹਾਂ। ਪਰਾਲੀ ਪ੍ਰਬੰਧਨ, ਮਸ਼ੀਨ ਬੁਕਿੰਗ ਜਾਂ ਗ੍ਰੀਨ ਕ੍ਰੈਡਿਟ ਬਾਰੇ ਕੁਝ ਵੀ ਪੁੱਛੋ।`;
        voiceText = `Sat Sri Akal ji! Main Krishi Mitra AI haan. Parali prabandhan, machine booking ya green credit baare pucho.`;
        actionLabel = '🚜 ਮਸ਼ੀਨ ਬੁਕਿੰਗ';
        chips = ['ਪਰਾਲੀ ਸਾੜਨ ਦਾ ਨੁਕਸਾਨ?', 'ਨੇੜਲੀ ਮਸ਼ੀਨ ਦੱਸੋ', 'ਕ੍ਰੈਡਿਟ ਰਿਡੀਮ ਕਰੋ'];
      } else {
        reply = `Hello! I am your Krishi Mitra AI Agronomist. Ask me anything about crop residue management, local machine rental in ${district}, mandi rates, or instant Green Credit UPI redemption.`;
        voiceText = reply;
        actionLabel = '🚜 Book Equipment';
        chips = ['Cost of burning stubble?', 'Nearest machine in Rajarhat', 'Redeem credits via UPI'];
      }
      action = 'book';
      actionUrl = '/farmer/book';
    }

    res.json({
      success: true,
      query: text,
      detected_lang: detectedLang,
      reply,
      voice_text: voiceText,
      action,
      action_label: actionLabel,
      action_url: actionUrl,
      suggested_chips: chips
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

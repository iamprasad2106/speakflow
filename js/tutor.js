const COMMON_FIXES = [
  {
    pattern: /\bmyself\s+([a-z]+)/i,
    fix: (m) => `My name is ${m[1][0].toUpperCase() + m[1].slice(1)}`,
    en: 'In standard English, introduce yourself with "I\'m..." or "My name is..." instead of "Myself...".',
    hi: '"Myself..." की जगह "I\'m..." या "My name is..." बोलना ज़्यादा सही और नेचुरल है।',
    mr: '"Myself..." ऐवजी "I\'m..." किंवा "My name is..." वापरा.',
  },
  {
    pattern: /\bi\s+am\s+agree\b/i,
    fix: () => 'I agree',
    en: '"Agree" is already a verb, so you don\'t need "am" before it.',
    hi: '"Agree" खुद एक verb है, इसलिए इसके आगे "am" नहीं लगता। सिर्फ "I agree" बोलें।',
    mr: '"Agree" हे स्वतःच क्रियापद आहे, त्यामुळे "am" लावू नका.',
  },
  {
    pattern: /\bdidn['’]?t\s+(went|came|ate|saw|took|spoke|wrote|sent|done|finished|attended|got)\b/i,
    fix: (m) => {
      const map = {
        went: 'go', came: 'come', ate: 'eat', saw: 'see', took: 'take',
        spoke: 'speak', wrote: 'write', sent: 'send', done: 'do',
        finished: 'finish', attended: 'attend', got: 'get',
      };
      return `didn't ${map[m[1].toLowerCase()] || m[1]}`;
    },
    en: 'After "did" or "didn\'t", always use the base form of the verb (e.g. "didn\'t go", not "didn\'t went").',
    hi: '"did" या "didn\'t" के बाद हमेशा verb का पहला form (go, finish, attend) आता है।',
    mr: '"did" किंवा "didn\'t" नंतर नेहमी मूळ क्रियापद (go, finish) वापरा.',
  },
  {
    pattern: /\bexplain\s+me\b/i,
    fix: () => 'explain it to me',
    en: 'Use "explain [something] to me" instead of "explain me".',
    hi: '"Explain me" की जगह "explain it to me" बोलें।',
    mr: '"Explain me" ऐवजी "explain it to me" म्हणा.',
  },
  {
    pattern: /\brevert\s+back\b/i,
    fix: () => 'reply / get back to you',
    en: '"Revert" already implies back; in everyday business English, "reply" or "get back to you" sounds much more natural.',
    hi: '"Revert back" की जगह "reply" या "get back to you" बोलें — ये ज़्यादा क्लियर और ग्लोबल लगता है।',
    mr: '"Revert back" ऐवजी "reply" किंवा "get back to you" वापरा.',
  },
  {
    pattern: /\breturn\s+back\b/i,
    fix: () => 'return',
    en: '"Return" already means go back, so you can drop "back".',
    hi: '"Return" का मतलब ही वापस जाना है, इसलिए "back" हटा दें।',
    mr: '"Return" म्हणजे परत येणे, त्यामुळे "back" काढून टाका.',
  },
  {
    pattern: /\bdiscuss\s+about\b/i,
    fix: () => 'discuss',
    en: 'Say "discuss the project" without "about".',
    hi: '"Discuss" के बाद "about" नहीं लगता। सीधा "discuss the project" बोलें।',
    mr: '"Discuss" नंतर "about" वापरू नका.',
  },
  {
    pattern: /\bmore\s+better\b/i,
    fix: () => 'much better',
    en: '"Better" is already comparative — say "better" or "much better".',
    hi: '"More better" गलत है — "better" या "much better" बोलें।',
    mr: '"More better" चुकीचे आहे — "much better" म्हणा.',
  },
  {
    pattern: /\bi\s+am\s+having\s+(a\s+)?(doubt|question|car|phone|idea|problem)\b/i,
    fix: (m) => `I have ${m[1] || 'a '}${m[2]}`,
    en: 'For owning things or having a question, use "I have" instead of "I am having".',
    hi: 'किसी चीज़ के होने या सवाल पूछने के लिए "I have a question" बोलें, "I am having" नहीं।',
    mr: 'प्रश्न किंवा वस्तू असल्याचे सांगताना "I have" वापरा.',
  },
  {
    pattern: /\bgood\s+name\b/i,
    fix: () => 'name',
    en: 'Simply ask "May I know your name?" — "good name" is a literal translation from Indian languages.',
    hi: 'सीधा पूछें "May I know your name?" — इंग्लिश में "good name" नहीं कहा जाता।',
    mr: 'थेट "May I know your name?" असे विचारा.',
  },
  {
    pattern: /\b(he|she|it)\s+don['’]?t\b/i,
    fix: (m) => `${m[1]} doesn't`,
    en: 'With he, she, or it, always use "doesn\'t" instead of "don\'t".',
    hi: 'he, she, it के साथ हमेशा "doesn\'t" आता है, "don\'t" नहीं।',
    mr: 'he, she, it सोबत नेहमी "doesn\'t" वापरा.',
  },
  {
    pattern: /\bdo\s+the\s+needful\b/i,
    fix: () => 'please take care of this / please let me know once done',
    en: 'For modern international English, say "Could you please take care of this?" instead of "do the needful".',
    hi: '"Do the needful" की जगह "Could you please take care of this?" ज़्यादा क्लियर और मॉडर्न है।',
    mr: '"Do the needful" ऐवजी "Could you please take care of this?" वापरा.',
  },
];

const HINGLISH_PHRASES = [
  { match: /samajh nahi aaya|samajh ni aaya/i, en: "I didn't quite catch that. Could you explain it once more?", hi: '"I didn\'t catch that" ज़्यादा नेचुरल और विनम्र है।' },
  { match: /thoda dheere bolo|dheere boliye/i, en: 'Could you please speak a little more slowly?', hi: 'किसी को धीरे बोलने के लिए "Could you please speak more slowly?" बोलें।' },
  { match: /main office se nikal raha|office se nikal/i, en: "I'm leaving the office now.", hi: 'अभी होने वाले काम के लिए "I\'m leaving..." (am + -ing) बोलें।' },
  { match: /kal milte hain|kal baat karte/i, en: 'Let\'s catch up tomorrow!', hi: 'दोस्त या कलीग से "Let\'s catch up tomorrow" कहना बहुत फ्रेंडली लगता है।' },
  { match: /mujhe madad chahiye|help chahiye/i, en: 'Could you give me a quick hand with this?', hi: 'काम पर मदद मांगने का नेचुरल तरीका: "Could you give me a quick hand?"' },
  { match: /main busy hu|main vyast/i, en: "I'm tied up right now — can I call you back in 15 minutes?", hi: '"I\'m busy" से ज़्यादा पोलाइट है "I\'m tied up right now".' },
  { match: /time kya hua|kitne baje/i, en: 'Do you happen to know what time it is?', hi: 'टाइम पूछने का पोलाइट तरीका।' },
  { match: /aapka kya plan|kya plan hai/i, en: 'What are your plans for today?', hi: 'किसी से प्लान पूछने के लिए सीधा "What are your plans...?" बोलें।' },
  { match: /mera kaam ho gaya|kaam complete/i, en: "I've wrapped up my work for today.", hi: '"Finished" की जगह "wrapped up" बोलने से आपकी English फ्लुएंट लगती है।' },
  { match: /galti ho gayi|sorry late/i, en: 'Thanks for your patience — sorry for the delay!', hi: 'माफी मांगने के साथ सामने वाले के धैर्य के लिए थैंक्स भी बोलें।' },
];

function buildOfflineReply(message, nativeLang = 'hi') {
  const text = message.trim();
  for (const hp of HINGLISH_PHRASES) {
    if (hp.match.test(text)) {
      return {
        source: 'coach',
        corrected: hp.en,
        reply: 'Here is how a fluent English speaker would say that naturally:',
        explanation: nativeLang === 'hi' ? hp.hi : `Natural phrasing: "${hp.en}"`,
        tip: 'Tap Listen, then repeat the sentence aloud once!',
      };
    }
  }
  const matchedFixes = [];

  for (const rule of COMMON_FIXES) {
    const m = text.match(rule.pattern);
    if (m) {
      const replacement = rule.fix(m);
      const reason = rule[nativeLang] || rule.en;
      matchedFixes.push({ original: m[0], replacement, reason, en: rule.en });
    }
  }

  if (matchedFixes.length > 0) {
    let corrected = text;
    for (const f of matchedFixes) {
      corrected = corrected.replace(f.original, f.replacement);
    }
    const primary = matchedFixes[0];
    return {
      source: 'coach',
      corrected,
      reply: `Great try! Here is a more natural way to say it:\n"${corrected}"`,
      explanation: nativeLang === 'en' ? primary.en : `${primary.reason}`,
      tip: matchedFixes.length > 1 ? `I also spotted ${matchedFixes.length - 1} more quick tweak(s) in the corrected version.` : 'Tap Listen to hear the natural rhythm, then say it aloud once!',
    };
  }

  const lower = text.toLowerCase();
  if (lower.includes('translate') || lower.includes('how to say') || lower.includes('in english')) {
    return {
      source: 'coach',
      corrected: null,
      reply: 'To translate a sentence naturally, keep it short: Who + Action + Detail. Try pasting the exact sentence you want to say in English (or switch on Live AI mode in AI Settings for instant multilingual translation!).',
      explanation:
        nativeLang === 'hi'
          ? 'टिप: पहले Subject (मैं/हम), फिर Verb (काम), और फिर बाकी जानकारी बोलें।'
          : 'Tip: Start with Subject (I/We) + Verb (action) + extra detail.',
      tip: 'You can also practice translation patterns inside the Path tab.',
    };
  }

  if (lower.includes('interview')) {
    return {
      source: 'coach',
      corrected: "Hi, I'm [Name]. Over the past two years, I've focused on delivering reliable results and collaborating closely with my team.",
      reply: 'For interviews, use the 3-step formula: Who you are → What you focus on → One concrete result.',
      explanation:
        nativeLang === 'hi'
          ? 'कभी भी "Myself" से शुरू न करें। "I\'m..." बोलकर सीधे अपने काम और एक उपलब्धि पर आएं।'
          : 'Avoid starting with "Myself...". Open with "I\'m..." and highlight one real outcome.',
      tip: 'Try Unit 3 in the Path tab or the Job Interview roleplay to practice aloud.',
    };
  }

  if (lower.includes('email') || lower.includes('message') || lower.includes('slack')) {
    return {
      source: 'coach',
      corrected: 'Hi [Name], just following up on the update we discussed. Could you please share the timeline by tomorrow afternoon? Thanks!',
      reply: 'Keep work messages warm and crisp: Friendly opener → Clear request ("Could you please...") → Simple close.',
      explanation:
        nativeLang === 'hi'
          ? '"Kindly revert" की जगह "Could you please share..." लिखने से आपका मैसेज ज़्यादा साफ और प्रोफेशनल लगता है।'
          : 'Swap "kindly revert" for "Could you please share..." for clear, modern workplace tone.',
      tip: 'Tap Listen to hear how natural and friendly it sounds.',
    };
  }

  const wordCount = text.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 4) {
    const cleanCap = text[0].toUpperCase() + text.slice(1) + (/[.?!]$/.test(text) ? '' : '.');
    return {
      source: 'coach',
      corrected: cleanCap,
      reply: `That already sounds clear! No common grammar traps found in:\n"${cleanCap}"`,
      explanation:
        nativeLang === 'hi'
          ? 'बढ़िया कोशिश! और ज़्यादा गहरे AI फीडबैक (किसी भी भाषा में अनुवाद और ग्रामर सुधार) के लिए ऊपर AI Settings में अपनी API key या Cloudflare Worker जोड़ें।'
          : 'Nice work! For deeper open-ended grammar analysis and live translation, connect a Live AI key in AI Settings (top right of Tutor).',
      tip: 'Try speaking your sentence slightly slower and stressing the key action word.',
    };
  }

  return {
    source: 'coach',
    corrected: null,
    reply: "I'm Nova, your English speaking coach! Type or speak any sentence you want me to check, or ask me how to phrase an email, interview answer, or everyday reply.",
    explanation:
      nativeLang === 'hi'
        ? 'उदाहरण के लिए लिखें: "Myself Prasad, I am agree with you" और देखें मैं इसे कैसे सुधारती हूँ!'
        : 'Try typing: "Myself Prasad, I am agree with you" to see an instant fix!',
    tip: 'Connect a Live AI key in AI Settings anytime for full LLM conversations.',
  };
}

export async function askNovaTutor({ message, nativeLang = 'hi', history = [], aiConfig = {} }) {
  const mode = aiConfig.mode || 'auto';

  // 1. Custom user-provided OpenAI-compatible endpoint/key (stored only in browser localStorage)
  if (mode === 'custom' && aiConfig.apiKey) {
    try {
      const endpoint = (aiConfig.endpoint || 'https://api.openai.com/v1/chat/completions').trim();
      const model = (aiConfig.model || 'gpt-4o-mini').trim();
      const sysPrompt = buildSystemPrompt(nativeLang);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiConfig.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            ...history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
            { role: 'user', content: message },
          ],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content || '';
      const parsed = safeParseTutorJson(raw);
      return { source: 'live-custom', ...parsed };
    } catch (err) {
      const fallback = buildOfflineReply(message, nativeLang);
      return {
        ...fallback,
        tip: `Live API request failed (${err.message}). Showing offline coach reply instead.`,
      };
    }
  }

  // 2. Cloudflare Pages Function (/api/tutor) when mode is 'auto' or 'worker'
  if (mode === 'auto' || mode === 'worker') {
    try {
      const res = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          nativeLang,
          history: history.slice(-6),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.configured !== false && data.reply) {
          return {
            source: 'live-worker',
            corrected: data.corrected || null,
            reply: data.reply,
            explanation: data.explanation || '',
            tip: data.tip || '',
          };
        }
      }
    } catch {
      // Silently fall back to offline smart coach
    }
  }

  // 3. Built-in offline smart coach
  return buildOfflineReply(message, nativeLang);
}

function buildSystemPrompt(nativeLang) {
  const langNames = {
    hi: 'Hindi', mr: 'Marathi', ta: 'Tamil', te: 'Telugu',
    kn: 'Kannada', bn: 'Bengali', gu: 'Gujarati', en: 'simple English',
  };
  const lang = langNames[nativeLang] || 'Hindi';
  return `You are Nova, a warm, patient spoken-English tutor (like Supernova AI). Help Indian learners speak natural, confident English without fear of mistakes.
Always respond strictly as a JSON object with keys:
- "reply": short encouraging English reply (1-2 sentences)
- "corrected": improved natural English sentence (or null if none needed)
- "explanation": concise, clear explanation written in ${lang} (1-2 sentences)
- "tip": one practical speaking/pronunciation tip in English.`;
}

function safeParseTutorJson(raw) {
  try {
    const obj = JSON.parse(raw);
    return {
      corrected: obj.corrected || null,
      reply: obj.reply || raw,
      explanation: obj.explanation || '',
      tip: obj.tip || '',
    };
  } catch {
    return {
      corrected: null,
      reply: raw || 'Good effort! Keep practicing aloud.',
      explanation: '',
      tip: '',
    };
  }
}

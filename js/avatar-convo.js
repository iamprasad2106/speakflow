import { normalizeWord, tokenizeDisplay } from './scoring.js?v=20261223k';
import {
  isRecognitionSupported,
  isSynthesisSupported,
  getEnglishVoices,
  stopSpeaking,
  createRecognizer,
} from './speech.js?v=20261223k';
import { recordPractice } from './storage.js?v=20261223k';

const AVATAR_FRAMES = {
  rest: './assets/maya/rest.jpg',
  ah: './assets/maya/ah.jpg',
  oh: './assets/maya/oh.jpg',
  ee: './assets/maya/ee.jpg',
  blink: './assets/maya/blink.jpg',
};

const FILLER_WORDS = new Set(['um', 'uh', 'er', 'ah', 'hmm', 'basically', 'literally']);
const FILLER_PHRASES = ['you know', 'i mean', 'kind of', 'sort of'];
const ENGAGEMENT_WORDS = new Set([
  'please', 'thank', 'thanks', 'appreciate', 'glad', 'nice', 'great', 'love',
  'enjoy', 'because', 'also', 'usually', 'would', 'could', 'maybe', 'sounds',
  'sure', 'happy', 'exciting', 'interesting', 'actually', 'definitely',
]);

/* ==================== PRE-PROGRAMMED 5-MINUTE CONVERSATIONS ==================== */
export const AVATAR_SCENARIOS = [
  {
    id: 'coffee-chat',
    title: 'Everyday Coffee Chat',
    badge: '5 min · 8 turns · Friendly',
    description: 'A relaxed, pre-programmed catch-up with Maya. No AI — just clear everyday prompts, responsive replies, and a programmatic scorecard at the end.',
    targetDurationSec: 300,
    turns: [
      {
        id: 'greet',
        topic: 'Greeting',
        targetSeconds: 30,
        prompt: "Hi there! I'm Maya. So nice to finally chat with you. How is your day going so far?",
        hint: "Try: Hi Maya! My day is going pretty well, thank you. How about you?",
        expectedKeywords: ['good', 'great', 'well', 'fine', 'busy', 'tired', 'okay', 'day', 'morning', 'evening', 'thanks', 'you'],
        quickReplies: [
          "Hi Maya! My day is going really well, thanks for asking. How about you?",
          "Hey Maya, it's been a bit busy today, but I'm glad to take a short break.",
        ],
        branches: [
          {
            match: ['tired', 'busy', 'long', 'stress', 'hectic', 'rough'],
            reply: "I hear you — busy days can really take a lot of energy. Taking five minutes to relax and chat is a smart move.",
          },
          {
            match: ['good', 'great', 'well', 'awesome', 'wonderful', 'nice', 'amazing', 'happy'],
            reply: "I'm really glad to hear that! A good mood makes practising English feel so much easier.",
          },
        ],
        defaultReply: "Thanks for sharing! It's always nice to check in and start a conversation warmly.",
      },
      {
        id: 'intro',
        topic: 'About You',
        targetSeconds: 35,
        prompt: "I'd love to get to know you a little. What are you currently working on, or what do you study?",
        hint: "Try: I work as a software engineer and I enjoy building helpful apps.",
        expectedKeywords: ['work', 'study', 'student', 'job', 'engineer', 'designer', 'teacher', 'business', 'company', 'college', 'school', 'learning', 'project', 'team'],
        quickReplies: [
          "I work in tech and spend most of my day solving problems with my team.",
          "I'm currently studying and trying to improve my spoken English for my career.",
        ],
        branches: [
          {
            match: ['study', 'student', 'college', 'school', 'university', 'exam'],
            reply: "That's awesome. Studying takes real focus, and practising speaking alongside it is a huge advantage.",
          },
          {
            match: ['engineer', 'developer', 'software', 'tech', 'coding', 'app', 'computer', 'product', 'design'],
            reply: "Very cool! Building things and working in tech means you probably collaborate with lots of people every day.",
          },
        ],
        defaultReply: "That sounds really interesting. Talking clearly about what you do is such a useful everyday skill.",
      },
      {
        id: 'drink',
        topic: 'Ordering a Drink',
        targetSeconds: 35,
        prompt: "Since we're pretending we're at a cozy café, what would you like to drink — coffee, tea, or something cold?",
        hint: "Try: I would like a hot cup of tea with a little honey, please.",
        expectedKeywords: ['coffee', 'tea', 'water', 'juice', 'milk', 'latte', 'hot', 'cold', 'iced', 'please', 'like', 'cup', 'sugar'],
        quickReplies: [
          "I would love a hot cup of tea with less sugar, please.",
          "An iced coffee sounds great right now, thank you!",
        ],
        branches: [
          {
            match: ['tea', 'chai', 'green', 'herbal'],
            reply: "Tea is such a comforting choice! A warm cup always slows the day down in the best way.",
          },
          {
            match: ['coffee', 'latte', 'cappuccino', 'espresso', 'americano'],
            reply: "Classic choice! Nothing beats the smell of fresh coffee while having a relaxed chat.",
          },
          {
            match: ['juice', 'water', 'cold', 'smoothie', 'lemonade', 'soda'],
            reply: "Nice and refreshing! Staying hydrated keeps your energy steady all afternoon.",
          },
        ],
        defaultReply: "Sounds delicious! Using 'I would like' and 'please' always makes ordering sound natural and polite.",
      },
      {
        id: 'routine',
        topic: 'Daily Routine',
        targetSeconds: 40,
        prompt: "Tell me about your usual morning routine. What's the first thing you do after you wake up?",
        hint: "Try: Usually I wake up around seven, drink some water, and go for a quick walk.",
        expectedKeywords: ['wake', 'morning', 'usually', 'walk', 'exercise', 'breakfast', 'coffee', 'tea', 'water', 'phone', 'shower', 'read', 'start', 'work', 'time'],
        quickReplies: [
          "I usually wake up around seven, have a glass of water, and check my plan for the day.",
          "First I drink tea, then I go for a short walk before starting work.",
        ],
        branches: [
          {
            match: ['walk', 'run', 'gym', 'exercise', 'yoga', 'workout', 'stretch'],
            reply: "Starting the day with movement is fantastic! That really sets a strong rhythm for everything else.",
          },
          {
            match: ['sleep', 'late', 'snooze', 'rush', 'hurry'],
            reply: "Haha, I totally relate! Some mornings just feel better with an extra ten minutes of rest.",
          },
        ],
        defaultReply: "That sounds like a solid routine. Notice how easy it feels to use words like 'usually' and 'then'.",
      },
      {
        id: 'weekend',
        topic: 'Hobbies & Weekend',
        targetSeconds: 40,
        prompt: "When the weekend finally arrives, what do you enjoy doing to recharge?",
        hint: "Try: On weekends I like to spend time with family, watch a movie, or cook something nice.",
        expectedKeywords: ['weekend', 'family', 'friends', 'movie', 'music', 'read', 'book', 'cook', 'travel', 'game', 'play', 'walk', 'relax', 'sleep', 'sport', 'enjoy', 'like'],
        quickReplies: [
          "On weekends I enjoy catching up with friends and watching a good movie.",
          "I like to relax at home, listen to music, and try cooking a new dish.",
        ],
        branches: [
          {
            match: ['movie', 'film', 'show', 'series', 'netflix', 'cinema'],
            reply: "Oh, nice! Movies and shows are also a surprisingly fun way to pick up natural everyday phrases.",
          },
          {
            match: ['cook', 'food', 'bake', 'eat', 'dinner', 'restaurant'],
            reply: "Cooking or exploring good food is one of the best ways to unwind after a busy week.",
          },
          {
            match: ['family', 'friends', 'kids', 'parents', 'people'],
            reply: "Quality time with the people you care about is honestly hard to beat.",
          },
        ],
        defaultReply: "I love that! Having something simple to look forward to makes the whole week brighter.",
      },
      {
        id: 'opinion',
        topic: 'Sharing an Opinion',
        targetSeconds: 40,
        prompt: "Here's a fun one: do you prefer learning something new from videos, books, or by practising with someone?",
        hint: "Try: I prefer practising with someone because I remember things better when I actually speak.",
        expectedKeywords: ['prefer', 'video', 'videos', 'book', 'books', 'practise', 'practice', 'someone', 'people', 'because', 'learn', 'better', 'think', 'feel', 'both', 'mix'],
        quickReplies: [
          "I prefer practising with someone because speaking aloud helps me remember much better.",
          "I think a mix of videos and real practice works best for me.",
        ],
        branches: [
          {
            match: ['video', 'videos', 'watch', 'youtube'],
            reply: "Videos are super convenient! You can pause, repeat, and hear real pronunciation whenever you want.",
          },
          {
            match: ['book', 'books', 'read', 'reading'],
            reply: "Books are wonderful for building deep vocabulary and seeing how clear sentences are structured.",
          },
          {
            match: ['practise', 'practice', 'speak', 'speaking', 'someone', 'people', 'talk'],
            reply: "I agree! Actually speaking out loud builds muscle memory way faster than just reading silently.",
          },
        ],
        defaultReply: "Great answer! Giving a reason with 'because' makes your English sound much more confident.",
      },
      {
        id: 'schedule',
        topic: 'Making Plans',
        targetSeconds: 40,
        prompt: "Let's imagine we want to meet for another five-minute chat next week. What day and time usually works best for you?",
        hint: "Try: Could we meet next Tuesday evening around six o'clock? That works well for me.",
        expectedKeywords: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'morning', 'afternoon', 'evening', 'night', 'week', 'tomorrow', 'time', 'works', 'meet', 'could'],
        quickReplies: [
          "Could we meet next Tuesday evening around six? That usually works well for me.",
          "Saturday morning sounds perfect for me if you're free then.",
        ],
        branches: [
          {
            match: ['morning', 'am'],
            reply: "Mornings work great — our minds are usually fresh and focused early in the day.",
          },
          {
            match: ['evening', 'night', 'pm'],
            reply: "Evenings are ideal for winding down with a short speaking session. Let's pencil that in!",
          },
        ],
        defaultReply: "Perfect! Suggesting a clear day and time is one of the most useful phrases in daily life.",
      },
      {
        id: 'wrapup',
        topic: 'Warm Goodbye',
        targetSeconds: 40,
        prompt: "Our five minutes are almost up! Before we wrap up, what's one thing you'd like to practise more in English?",
        hint: "Try: Thanks Maya! I'd like to practise speaking more smoothly and using better vocabulary.",
        expectedKeywords: ['thanks', 'thank', 'bye', 'goodbye', 'vocabulary', 'fluency', 'confidence', 'grammar', 'pronunciation', 'speaking', 'listening', 'interview', 'work', 'smoothly', 'faster'],
        quickReplies: [
          "Thank you, Maya! I want to practise speaking with more confidence and fewer pauses.",
          "Thanks for the chat! I'd like to improve my everyday vocabulary and pronunciation.",
        ],
        branches: [
          {
            match: ['confidence', 'nervous', 'hesitate', 'pause', 'shy', 'smooth'],
            reply: "Confidence grows every single time you finish a conversation like this one. You did really well!",
          },
          {
            match: ['vocab', 'vocabulary', 'words', 'grammar', 'pronunciation', 'accent'],
            reply: "Focusing on just a few useful words each day makes a huge difference. You're on the right track!",
          },
        ],
        defaultReply: "Thank you so much for chatting with me today! Let's take a look at your programmatic scorecard now.",
      },
    ],
  },
  {
    id: 'team-checkin',
    title: 'Casual Work Check-in',
    badge: '5 min · 6 turns · Workplace',
    description: 'A realistic five-minute 1:1 update with Maya, your teammate. Practise sharing progress, blockers, and next steps — zero AI required.',
    targetDurationSec: 300,
    turns: [
      {
        id: 'checkin-greet',
        topic: 'Check-in Opening',
        targetSeconds: 40,
        prompt: "Hey! Thanks for hopping on our quick five-minute check-in. How is your week shaping up so far?",
        hint: "Try: Hey Maya, thanks for making time. My week has been productive and fairly calm.",
        expectedKeywords: ['thanks', 'week', 'good', 'busy', 'productive', 'going', 'well', 'fine', 'great', 'calm'],
        quickReplies: [
          "Hey Maya! Thanks for making time. My week has been pretty productive so far.",
          "Hi! It's been a busy week with a few deadlines, but things are moving forward.",
        ],
        branches: [
          {
            match: ['busy', 'deadline', 'lot', 'hectic'],
            reply: "Good to know — let's keep this crisp so you can stay focused on your priorities.",
          },
        ],
        defaultReply: "Glad to hear we're connected! Let's jump right into your updates.",
      },
      {
        id: 'win',
        topic: 'Weekly Win',
        targetSeconds: 50,
        prompt: "First, what's one thing you completed or made good progress on recently?",
        hint: "Try: I finished updating the user guide and shared it with the team yesterday.",
        expectedKeywords: ['finished', 'completed', 'done', 'progress', 'updated', 'fixed', 'built', 'shared', 'project', 'task', 'feature', 'report', 'team', 'yesterday', 'week'],
        quickReplies: [
          "I finished my main task for the sprint and shared the update with the team.",
          "I made solid progress on our report and cleaned up a couple of open questions.",
        ],
        branches: [],
        defaultReply: "Nice work! Keeping updates specific and clear makes standups effortless.",
      },
      {
        id: 'blocker',
        topic: 'Challenge / Blocker',
        targetSeconds: 55,
        prompt: "Is anything slowing you down right now, or any task that feels a bit tricky?",
        hint: "Try: Right now I'm waiting for feedback on the final design before I can move ahead.",
        expectedKeywords: ['waiting', 'blocked', 'slow', 'feedback', 'issue', 'problem', 'nothing', 'smooth', 'tricky', 'help', 'review', 'clear', 'time', 'need'],
        quickReplies: [
          "I'm just waiting on a quick review from a teammate, otherwise everything is on track.",
          "Nothing major is blocking me right now — I'm making steady progress.",
        ],
        branches: [
          {
            match: ['nothing', 'none', 'smooth', 'good', 'clear', 'track'],
            reply: "Love hearing that! Smooth momentum is always a great sign.",
          },
        ],
        defaultReply: "Flagging small blockers early saves everyone a lot of time later.",
      },
      {
        id: 'priority',
        topic: 'Next Priority',
        targetSeconds: 50,
        prompt: "What is your top priority for tomorrow or the rest of the week?",
        hint: "Try: Tomorrow I plan to wrap up testing and prepare a short demo for the group.",
        expectedKeywords: ['tomorrow', 'plan', 'priority', 'focus', 'next', 'wrap', 'finish', 'test', 'testing', 'prepare', 'demo', 'meeting', 'send', 'start'],
        quickReplies: [
          "Tomorrow I'm going to focus on finishing the review and preparing my next task.",
          "My main priority is wrapping up the final details before Friday's meeting.",
        ],
        branches: [],
        defaultReply: "Sounds like a super clear plan. Having one main priority keeps the day focused.",
      },
      {
        id: 'followup',
        topic: 'Scheduling Follow-up',
        targetSeconds: 50,
        prompt: "Should we sync again later this week? Let me know what day works best for you.",
        hint: "Try: Yes, let's do a quick sync on Thursday afternoon around three o'clock.",
        expectedKeywords: ['yes', 'sure', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'morning', 'afternoon', 'evening', 'sync', 'call', 'meet', 'works', 'time'],
        quickReplies: [
          "Sure, Thursday afternoon around three o'clock works great for me.",
          "Yes, a quick ten-minute sync on Friday morning would be helpful.",
        ],
        branches: [],
        defaultReply: "Awesome, that works on my end too.",
      },
      {
        id: 'checkin-end',
        topic: 'Polite Close',
        targetSeconds: 55,
        prompt: "Thanks for the crisp update! Anything else you want to add before we wrap up?",
        hint: "Try: That covers everything on my side. Thanks for your time, Maya! Have a great day.",
        expectedKeywords: ['thanks', 'thank', 'all', 'everything', 'good', 'great', 'day', 'bye', 'appreciate', 'time', 'covers'],
        quickReplies: [
          "That covers everything from my side. Thanks for checking in, Maya — have a great day!",
          "No, I'm all set. I appreciate your time and talk to you soon!",
        ],
        branches: [],
        defaultReply: "Have a wonderful rest of your day! Let's check your programmatic performance report.",
      },
    ],
  },
];

/* ==================== LIGHTWEIGHT SYNONYM / STEM MAP ==================== */
const KEYWORD_EQUIVALENTS = {
  good: ['great', 'fine', 'well', 'nice', 'awesome', 'wonderful', 'lovely', 'pretty', 'cool', 'amazing'],
  great: ['good', 'awesome', 'wonderful', 'fantastic', 'excellent', 'amazing'],
  well: ['good', 'fine', 'great', 'better'],
  thanks: ['thank', 'appreciate', 'grateful'],
  thank: ['thanks', 'appreciate'],
  work: ['working', 'worked', 'job', 'office', 'career', 'role'],
  study: ['studying', 'studied', 'student', 'learning', 'learn', 'college', 'school'],
  practise: ['practice', 'practicing', 'practising', 'speak', 'speaking'],
  practice: ['practise', 'practicing', 'practising', 'speak', 'speaking'],
  coffee: ['latte', 'cappuccino', 'espresso', 'americano', 'mocha'],
  tea: ['chai', 'matcha', 'green', 'herbal'],
  movie: ['movies', 'film', 'films', 'show', 'shows', 'series', 'cinema'],
  book: ['books', 'novel', 'read', 'reading'],
  video: ['videos', 'youtube', 'watch', 'watching'],
  friend: ['friends', 'buddy', 'mates'],
  friends: ['friend', 'people', 'colleagues'],
  finish: ['finished', 'complete', 'completed', 'done', 'wrapped', 'wrap'],
  finished: ['finish', 'complete', 'completed', 'done', 'wrapped'],
  completed: ['complete', 'finished', 'finish', 'done'],
};

function matchesKeyword(expectedKw, wordSet) {
  const norm = normalizeWord(expectedKw);
  if (!norm) return false;
  if (wordSet.has(norm)) return true;
  if (norm.endsWith('s') && wordSet.has(norm.slice(0, -1))) return true;
  if (wordSet.has(`${norm}s`)) return true;
  const alts = KEYWORD_EQUIVALENTS[norm] || [];
  return alts.some((alt) => wordSet.has(alt));
}

function pickScriptedReply(turn, transcript) {
  const words = tokenizeDisplay(transcript).map(normalizeWord).filter(Boolean);
  const wordSet = new Set(words);
  for (const branch of turn.branches || []) {
    if (branch.match.some((kw) => matchesKeyword(kw, wordSet))) {
      return branch.reply;
    }
  }
  return turn.defaultReply;
}

/* ==================== PROGRAMMATIC EVALUATOR (NO AI) ==================== */
export function evaluateAvatarTurn(turn, rawText, { durationSeconds = 0, usedVoice = false } = {}) {
  const cleaned = String(rawText || '').trim();
  const displayTokens = tokenizeDisplay(cleaned);
  const normWords = displayTokens.map(normalizeWord).filter(Boolean);
  const wordSet = new Set(normWords);
  const wordCount = normWords.length;

  if (wordCount === 0) {
    return {
      turnId: turn.id,
      topic: turn.topic,
      prompt: turn.prompt,
      response: '',
      usedVoice,
      wordCount: 0,
      wpm: null,
      matchedKeywords: [],
      missedKeywords: turn.expectedKeywords.slice(0, 4),
      fillerCount: 0,
      fillersFound: [],
      hasPoliteOrConnector: false,
      startsProperly: false,
      hasRepetitionIssue: false,
      completenessScore: 0,
      keywordScore: 0,
      qualityScore: 0,
      engagementScore: 0,
      score: 0,
      tip: 'Try giving a full sentence response.',
    };
  }

  // 1. Completeness (30 pts): target 8+ words for full marks
  const completenessScore = Math.round(Math.min(1, wordCount / 8) * 30);

  // 2. Topic / Keyword Coverage (35 pts)
  const matchedKeywords = [];
  const missedKeywords = [];
  for (const kw of turn.expectedKeywords || []) {
    if (matchesKeyword(kw, wordSet)) matchedKeywords.push(kw);
    else missedKeywords.push(kw);
  }
  const targetKwHits = Math.min(3, Math.max(1, Math.ceil((turn.expectedKeywords?.length || 1) * 0.2)));
  const keywordScore = Math.round(Math.min(1, matchedKeywords.length / targetKwHits) * 35);

  // 3. Sentence Quality & Grammar Heuristics (20 pts)
  const lower = cleaned.toLowerCase();
  const fillersFound = [];
  for (const w of normWords) {
    if (FILLER_WORDS.has(w)) fillersFound.push(w);
  }
  for (const phrase of FILLER_PHRASES) {
    if (lower.includes(phrase)) fillersFound.push(phrase);
  }
  const fillerCount = fillersFound.length;

  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < normWords.length; i++) {
    if (normWords[i] === normWords[i - 1]) {
      currentRun += 1;
      maxRun = Math.max(maxRun, currentRun);
    } else {
      currentRun = 1;
    }
  }
  const hasRepetitionIssue = maxRun >= 3;
  const startsProperly = /^[A-Z]/.test(cleaned) || usedVoice || wordCount >= 4;

  let qualityScore = 20;
  if (wordCount < 4) qualityScore -= 8;
  else if (wordCount < 6) qualityScore -= 3;
  if (!startsProperly) qualityScore -= 3;
  qualityScore -= Math.min(8, fillerCount * 3);
  if (hasRepetitionIssue) qualityScore -= 4;
  qualityScore = Math.max(0, qualityScore);

  // 4. Politeness & Engagement (15 pts)
  const hasPoliteOrConnector =
    cleaned.includes('?') || normWords.some((w) => ENGAGEMENT_WORDS.has(w));
  const engagementScore = hasPoliteOrConnector ? 15 : wordCount >= 8 ? 9 : 5;

  const score = Math.min(100, completenessScore + keywordScore + qualityScore + engagementScore);

  const wpm =
    usedVoice && durationSeconds >= 1.5
      ? Math.round((wordCount / durationSeconds) * 60)
      : null;

  let tip = 'Clear, natural reply!';
  if (wordCount < 5) {
    tip = 'Try expanding into a full sentence (6–12 words) to build fluency.';
  } else if (fillerCount >= 2) {
    tip = `Watch out for filler words (${[...new Set(fillersFound)].join(', ')}). A short silent pause sounds calmer.`;
  } else if (matchedKeywords.length === 0) {
    tip = `Try weaving in topic words like: ${missedKeywords.slice(0, 3).join(', ')}.`;
  } else if (!hasPoliteOrConnector) {
    tip = 'Adding a connector ("because", "also") or polite phrase ("thanks", "please") makes it flow even better.';
  }

  return {
    turnId: turn.id,
    topic: turn.topic,
    prompt: turn.prompt,
    response: cleaned,
    usedVoice,
    wordCount,
    wpm,
    matchedKeywords,
    missedKeywords: missedKeywords.slice(0, 4),
    fillerCount,
    fillersFound: [...new Set(fillersFound)],
    hasPoliteOrConnector,
    startsProperly,
    hasRepetitionIssue,
    completenessScore,
    keywordScore,
    qualityScore,
    engagementScore,
    score,
    tip,
  };
}

export function evaluateAvatarSession(scenario, turnResults, elapsedSeconds) {
  const totalTurns = scenario.turns.length;
  const completedTurns = turnResults.filter((r) => r.wordCount > 0).length;
  const totalWords = turnResults.reduce((sum, r) => sum + r.wordCount, 0);
  const avgWordsPerTurn = completedTurns > 0 ? Math.round((totalWords / completedTurns) * 10) / 10 : 0;
  const totalFillers = turnResults.reduce((sum, r) => sum + r.fillerCount, 0);

  const avgScore = completedTurns > 0
    ? Math.round(turnResults.reduce((sum, r) => sum + r.score, 0) / totalTurns)
    : 0;

  const avgCompletenessPct = totalTurns > 0
    ? Math.round((turnResults.reduce((s, r) => s + r.completenessScore, 0) / (totalTurns * 30)) * 100)
    : 0;
  const avgKeywordPct = totalTurns > 0
    ? Math.round((turnResults.reduce((s, r) => s + r.keywordScore, 0) / (totalTurns * 35)) * 100)
    : 0;
  const avgQualityPct = totalTurns > 0
    ? Math.round((turnResults.reduce((s, r) => s + r.qualityScore, 0) / (totalTurns * 20)) * 100)
    : 0;
  const avgEngagementPct = totalTurns > 0
    ? Math.round((turnResults.reduce((s, r) => s + r.engagementScore, 0) / (totalTurns * 15)) * 100)
    : 0;

  const wpmEntries = turnResults.map((r) => r.wpm).filter((v) => typeof v === 'number' && v > 0);
  const avgWpm = wpmEntries.length
    ? Math.round(wpmEntries.reduce((a, b) => a + b, 0) / wpmEntries.length)
    : null;

  let tier = 'Just Getting Started';
  let summary = 'Nice first run! Try completing every turn with a full sentence to boost your score.';
  if (avgScore >= 82) {
    tier = 'Confident Speaker';
    summary = 'Strong, complete answers with great topic coverage and natural flow.';
  } else if (avgScore >= 65) {
    tier = 'Steady Progress';
    summary = 'Solid five-minute conversation! A couple of extra details per answer will take you over 80.';
  } else if (avgScore >= 45) {
    tier = 'Good Warm-Up';
    summary = 'You kept the conversation moving. Focus on slightly longer sentences and topic keywords.';
  }

  const strengths = [];
  const improvements = [];

  if (completedTurns === totalTurns) strengths.push(`Completed all ${totalTurns} conversation turns.`);
  else improvements.push(`Complete all ${totalTurns} turns (${completedTurns} answered this run).`);

  if (avgKeywordPct >= 70) strengths.push('Covered key conversation topics naturally.');
  else improvements.push('Include more topic-specific vocabulary from the prompt hints.');

  if (totalFillers === 0 && completedTurns > 0) strengths.push('Zero filler words detected (clean delivery!).');
  else if (totalFillers >= 2) improvements.push(`Reduce filler words (${totalFillers} detected). Try pausing quietly instead.`);

  if (avgWordsPerTurn >= 8) strengths.push(`Strong detail with ~${avgWordsPerTurn} words per turn.`);
  else improvements.push(`Aim for 8+ words per turn (currently ${avgWordsPerTurn}).`);

  if (avgEngagementPct >= 75) strengths.push('Used polite phrasing and natural connectors.');
  else improvements.push('Add connectors ("because", "also") or polite openers ("thanks", "could we").');

  if (avgWpm) {
    if (avgWpm >= 105 && avgWpm <= 165) strengths.push(`Balanced speaking pace (${avgWpm} WPM).`);
    else if (avgWpm < 105) improvements.push(`Pace was unhurried (${avgWpm} WPM) — try connecting phrases smoothly.`);
    else improvements.push(`Pace was brisk (${avgWpm} WPM) — slow down slightly on key words.`);
  }

  return {
    evaluatedBy: 'SpeakFlow Deterministic Evaluator v1 (No AI)',
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    evaluatedAt: new Date().toISOString(),
    overallScore: avgScore,
    tier,
    summary,
    elapsedSeconds,
    targetDurationSec: scenario.targetDurationSec,
    completedTurns,
    totalTurns,
    totalWords,
    avgWordsPerTurn,
    totalFillers,
    avgWpm,
    metrics: {
      completenessPct: avgCompletenessPct,
      keywordPct: avgKeywordPct,
      qualityPct: avgQualityPct,
      engagementPct: avgEngagementPct,
    },
    strengths,
    improvements,
    turns: turnResults,
  };
}

/* ==================== VISEME LIP-SYNC MAPPER ==================== */
function wordToVisemes(word) {
  const clean = String(word || '').toLowerCase().replace(/[^a-z']/g, '');
  if (!clean) return ['rest'];
  const seq = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    const next = clean[i + 1] || '';
    const pair = ch + next;

    if (pair === 'oo' || pair === 'ou' || pair === 'ow') {
      seq.push('oh');
      i += 2;
    } else if (pair === 'ee' || pair === 'ea' || pair === 'sh' || pair === 'ch' || pair === 'th') {
      seq.push('ee');
      i += 2;
    } else if (pair === 'ai' || pair === 'ay' || pair === 'ar') {
      seq.push('ah');
      i += 2;
    } else if ('ouwq'.includes(ch)) {
      seq.push('oh');
      i += 1;
    } else if ('aeh'.includes(ch)) {
      seq.push('ah');
      i += 1;
    } else if ('iszdnlfvtrc'.includes(ch)) {
      seq.push('ee');
      i += 1;
    } else if ('mbp'.includes(ch)) {
      seq.push('rest');
      i += 1;
    } else {
      i += 1;
    }
  }
  // Cap per-word visemes and keep transitions punchy
  const deduped = [];
  for (const v of seq) {
    if (deduped[deduped.length - 1] !== v) deduped.push(v);
  }
  return deduped.length ? deduped.slice(0, 4) : ['ah'];
}

function buildVisemeTimeline(text, rate = 1.0) {
  const tokens = String(text || '').trim().split(/\s+/).filter(Boolean);
  const events = [];
  const scale = 1 / Math.max(0.65, Math.min(1.4, rate));
  let cursor = 0;

  for (const token of tokens) {
    const visemes = wordToVisemes(token);
    const baseWordMs = Math.max(150, Math.min(480, token.length * 52 + 95)) * scale;
    const stepMs = baseWordMs / visemes.length;

    for (const viseme of visemes) {
      events.push({ time: cursor, viseme, word: token });
      cursor += stepMs;
    }

    // Brief natural mouth close between words / punctuation pauses
    if (/[,.!?;:—]/.test(token)) {
      events.push({ time: cursor, viseme: 'rest', word: '' });
      cursor += (/[.!?]/.test(token) ? 320 : 180) * scale;
    } else {
      events.push({ time: cursor, viseme: 'rest', word: '' });
      cursor += 35 * scale;
    }
  }

  events.push({ time: cursor, viseme: 'rest', word: '' });
  return { events, totalMs: cursor };
}

/* ==================== AVATAR RIG CONTROLLER ==================== */
class AvatarRig {
  constructor(stageEl) {
    this.stage = stageEl;
    this.frames = {};
    Object.keys(AVATAR_FRAMES).forEach((key) => {
      const img = stageEl.querySelector(`[data-frame="${key}"]`);
      if (img) this.frames[key] = img;
    });
    this.currentFrame = 'rest';
    this.isSpeaking = false;
    this.isBlinking = false;
    this.blinkTimer = null;
    this.lipTimer = null;
    this.safetyTimer = null;
    this.lastBoundaryAt = 0;
    this.scheduleBlink();
  }

  showFrame(name) {
    if (!this.frames[name]) name = 'rest';
    if (this.currentFrame === name) return;
    Object.entries(this.frames).forEach(([key, img]) => {
      img.classList.toggle('is-active', key === name);
    });
    this.currentFrame = name;
  }

  setMode(mode) {
    // mode: 'idle' | 'speaking' | 'listening' | 'happy'
    this.stage.dataset.mode = mode;
    if (mode !== 'speaking') {
      this.isSpeaking = false;
      this.clearLipSync();
      this.showFrame(this.isBlinking ? 'blink' : 'rest');
    }
  }

  pulseHappy() {
    this.stage.classList.remove('is-happy');
    void this.stage.offsetWidth;
    this.stage.classList.add('is-happy');
    clearTimeout(this._happyT);
    this._happyT = setTimeout(() => this.stage.classList.remove('is-happy'), 950);
  }

  scheduleBlink() {
    clearTimeout(this.blinkTimer);
    const delay = 2600 + Math.random() * 2800;
    this.blinkTimer = setTimeout(() => {
      if (!this.isSpeaking) {
        this.isBlinking = true;
        this.showFrame('blink');
        setTimeout(() => {
          this.isBlinking = false;
          if (!this.isSpeaking) this.showFrame('rest');
          this.scheduleBlink();
        }, 140);
      } else {
        this.scheduleBlink();
      }
    }, delay);
  }

  clearLipSync() {
    clearTimeout(this.lipTimer);
    clearTimeout(this.safetyTimer);
    this.lipTimer = null;
    this.safetyTimer = null;
  }

  playVisemeTimeline(events, startIdx = 0) {
    clearTimeout(this.lipTimer);
    if (!this.isSpeaking || startIdx >= events.length) {
      this.showFrame('rest');
      return;
    }
    const cur = events[startIdx];
    this.showFrame(cur.viseme);

    const next = events[startIdx + 1];
    if (!next) {
      this.lipTimer = setTimeout(() => {
        if (!this.isSpeaking) this.showFrame('rest');
      }, 90);
      return;
    }
    const delay = Math.max(40, next.time - cur.time);
    this.lipTimer = setTimeout(() => {
      this.playVisemeTimeline(events, startIdx + 1);
    }, delay);
  }

  syncToWord(word, rate = 1.0) {
    if (!this.isSpeaking) return;
    this.lastBoundaryAt = Date.now();
    const { events } = buildVisemeTimeline(word, rate);
    this.playVisemeTimeline(events, 0);
  }

  speak(text, { rate = 1.0, voiceName = '', muted = false, onStateChange, onDone } = {}) {
    this.clearLipSync();
    stopSpeaking();

    const { events, totalMs } = buildVisemeTimeline(text, rate);
    this.isSpeaking = true;
    this.setMode('speaking');
    this.isSpeaking = true;
    onStateChange?.('speaking');

    const finish = () => {
      this.clearLipSync();
      this.isSpeaking = false;
      this.setMode('idle');
      onStateChange?.('idle');
      onDone?.();
    };

    // Start baseline lip-sync immediately so movement feels instantaneous
    this.playVisemeTimeline(events, 0);

    if (muted || !isSynthesisSupported()) {
      this.safetyTimer = setTimeout(finish, Math.max(1200, totalMs + 150));
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.pitch = 1.04;

    const voices = getEnglishVoices();
    const preferredFemale = voices.find((v) =>
      /samantha|serena|victoria|karen|zira|ava|allison|google us english|natural/i.test(v.name)
    );
    const chosen =
      voices.find((v) => v.name === voiceName) ||
      preferredFemale ||
      voices.find((v) => v.lang === 'en-US') ||
      voices[0];

    if (chosen) {
      utterance.voice = chosen;
      utterance.lang = chosen.lang;
    } else {
      utterance.lang = 'en-US';
    }

    utterance.onboundary = (event) => {
      if (event.name === 'word') {
        const rest = text.slice(event.charIndex);
        const match = rest.match(/^\S+/);
        if (match) {
          this.syncToWord(match[0], rate);
        }
      }
    };

    utterance.onend = finish;
    utterance.onerror = () => finish();

    // Safety fallback in case a browser forgets to fire onend
    this.safetyTimer = setTimeout(finish, Math.max(3000, totalMs * 1.9 + 1800));

    window.speechSynthesis.speak(utterance);
  }

  stop() {
    stopSpeaking();
    this.clearLipSync();
    this.isSpeaking = false;
    this.setMode('idle');
  }

  destroy() {
    clearTimeout(this.blinkTimer);
    clearTimeout(this._happyT);
    this.stop();
  }
}

/* ==================== FEATURE CONTROLLER ==================== */
function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function initAvatarFeature({ getPrefs, onSessionComplete, toast } = {}) {
  const root = document.getElementById('view-avatar');
  if (!root) return { onShow() {}, onHide() {} };

  const el = (id) => document.getElementById(id);
  const stage = el('maya-stage');
  const rig = new AvatarRig(stage);

  let activeScenario = AVATAR_SCENARIOS[0];
  let turnIndex = 0;
  let sessionStarted = false;
  let sessionFinished = false;
  let sessionStartMs = 0;
  let elapsedSec = 0;
  let clockInterval = null;
  let turnResults = [];
  let transcriptLog = [];
  let latestReport = null;
  let muted = false;
  let avatarRate = 1.0;
  let recognizer = null;
  let recStartMs = 0;
  let isRecording = false;
  let isAdvancing = false;

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function setStatus(label, state = 'idle') {
    const pill = el('maya-status-pill');
    const txt = el('maya-status-text');
    if (pill) pill.dataset.state = state;
    if (txt) txt.textContent = label;
  }

  function updateClockUI() {
    const target = activeScenario.targetDurationSec;
    if (el('maya-timer')) el('maya-timer').textContent = `${formatClock(elapsedSec)} / ${formatClock(target)}`;
    if (el('maya-timer-bar')) {
      const pct = Math.min(100, Math.round((elapsedSec / target) * 100));
      el('maya-timer-bar').style.width = `${pct}%`;
    }
  }

  function startClock() {
    clearInterval(clockInterval);
    if (!sessionStartMs) sessionStartMs = Date.now();
    clockInterval = setInterval(() => {
      if (!sessionFinished) {
        elapsedSec = Math.floor((Date.now() - sessionStartMs) / 1000);
        updateClockUI();
      }
    }, 500);
  }

  function stopClock() {
    clearInterval(clockInterval);
    clockInterval = null;
  }

  function stopRec() {
    if (recognizer) {
      try { recognizer.stop(); } catch {}
      recognizer = null;
    }
    isRecording = false;
    const btn = el('btn-maya-mic');
    if (btn) {
      btn.classList.remove('is-recording');
      btn.textContent = 'Speak Reply';
    }
  }

  function mayaSpeak(text, onDone) {
    if (el('maya-caption')) el('maya-caption').textContent = text;
    rig.speak(text, {
      rate: avatarRate,
      voiceName: getPrefs?.()?.voiceName || '',
      muted,
      onStateChange: (s) => {
        if (s === 'speaking') setStatus('Maya is speaking…', 'speaking');
        else if (!isRecording) setStatus(sessionStarted && !sessionFinished ? 'Your turn to reply' : 'Ready to chat', 'idle');
      },
      onDone,
    });
  }

  function renderScenarioPicker() {
    const wrap = el('maya-scenario-picker');
    if (!wrap) return;
    wrap.innerHTML = AVATAR_SCENARIOS.map(
      (sc) => `
      <button type="button" class="maya-scenario-chip ${sc.id === activeScenario.id ? 'is-active' : ''}" data-maya-scenario="${sc.id}">
        <strong>${esc(sc.title)}</strong>
        <span>${esc(sc.badge)}</span>
      </button>`
    ).join('');
  }

  function renderTurnLog() {
    const log = el('maya-chat-log');
    if (!log) return;
    if (!transcriptLog.length) {
      log.innerHTML = `<div class="maya-log-empty">Your conversation transcript will appear here as you talk with Maya.</div>`;
      return;
    }
    log.innerHTML = transcriptLog
      .map(
        (item) => `
      <div class="maya-msg ${item.role === 'maya' ? 'is-maya' : 'is-user'}">
        <div class="maya-msg-meta">${item.role === 'maya' ? `Maya · ${esc(item.topic || 'Host')}` : `You${item.score != null ? ` · ${item.score}%` : ''}`}</div>
        <div class="maya-msg-body">${esc(item.text)}</div>
      </div>`
      )
      .join('');
    log.scrollTop = log.scrollHeight;
  }

  function renderCurrentPrompt() {
    const turn = activeScenario.turns[turnIndex];
    const progressEl = el('maya-turn-progress');
    if (progressEl) {
      progressEl.textContent = sessionFinished
        ? `Done · ${activeScenario.turns.length}/${activeScenario.turns.length}`
        : `Turn ${turnIndex + 1} / ${activeScenario.turns.length}`;
    }

    const hintEl = el('maya-hint-text');
    const quickEl = el('maya-quick-replies');
    const topicEl = el('maya-current-topic');

    if (turn && !sessionFinished) {
      if (topicEl) topicEl.textContent = `Topic: ${turn.topic}`;
      if (hintEl) hintEl.textContent = turn.hint;
      if (quickEl) {
        quickEl.innerHTML = (turn.quickReplies || [])
          .map(
            (q) => `<button type="button" class="maya-quick-btn" data-quick-reply="${esc(q)}">“${esc(q)}”</button>`
          )
          .join('');
      }
    } else {
      if (topicEl) topicEl.textContent = 'Session complete';
      if (quickEl) quickEl.innerHTML = '';
    }
  }

  function updateControlsVisibility() {
    const introBox = el('maya-start-panel');
    const replyBox = el('maya-reply-panel');
    const reportBox = el('maya-report-panel');
    if (introBox) introBox.hidden = sessionStarted || sessionFinished;
    if (replyBox) replyBox.hidden = !sessionStarted || sessionFinished;
    if (reportBox) reportBox.hidden = !sessionFinished;
  }

  function resetSession(speakPreview = false) {
    rig.stop();
    stopRec();
    stopClock();
    turnIndex = 0;
    sessionStarted = false;
    sessionFinished = false;
    sessionStartMs = 0;
    elapsedSec = 0;
    turnResults = [];
    transcriptLog = [];
    latestReport = null;
    isAdvancing = false;
    if (el('maya-typed-input')) el('maya-typed-input').value = '';
    if (el('maya-hint-box')) el('maya-hint-box').hidden = true;
    if (el('maya-caption')) {
      el('maya-caption').textContent = `Ready for “${activeScenario.title}”. Press Start Conversation or Test Lip Sync to hear Maya speak!`;
    }
    setStatus('Ready to chat', 'idle');
    updateClockUI();
    renderScenarioPicker();
    renderTurnLog();
    renderCurrentPrompt();
    updateControlsVisibility();

    if (speakPreview) {
      mayaSpeak("Hi! I'm Maya. Whenever you're ready, tap Start Conversation and we'll do a quick five-minute chat together.");
    }
  }

  function startSession() {
    resetSession(false);
    sessionStarted = true;
    sessionStartMs = Date.now();
    startClock();
    updateControlsVisibility();
    renderCurrentPrompt();

    const first = activeScenario.turns[0];
    transcriptLog.push({ role: 'maya', topic: first.topic, text: first.prompt });
    renderTurnLog();
    mayaSpeak(first.prompt);
  }

  function finishSession() {
    stopClock();
    stopRec();
    sessionFinished = true;
    elapsedSec = Math.max(1, Math.floor((Date.now() - sessionStartMs) / 1000));
    updateClockUI();

    // Fill any skipped turns with empty evaluations so total counts match
    const filled = activeScenario.turns.map((turn, idx) => {
      return turnResults[idx] || evaluateAvatarTurn(turn, '', { durationSeconds: 0, usedVoice: false });
    });

    latestReport = evaluateAvatarSession(activeScenario, filled, elapsedSec);
    renderReport(latestReport);
    updateControlsVisibility();
    renderCurrentPrompt();
    setStatus('Session complete', 'idle');
    rig.pulseHappy();

    // Log speaking minutes + XP locally via app.js callback (no AI involved)
    const xpEarned = Math.max(15, Math.round(latestReport.overallScore * 0.6));
    try {
      onSessionComplete?.(latestReport, xpEarned);
    } catch {
      // Keep standalone safe even if storage schema changes
    }

    toast?.(`Session complete! Programmatic score: ${latestReport.overallScore}% (+${xpEarned} XP)`);
  }

  function renderReport(report) {
    const scoreEl = el('maya-rep-score');
    const tierEl = el('maya-rep-tier');
    const sumEl = el('maya-rep-summary');
    const metaEl = el('maya-rep-meta');
    const barsEl = el('maya-rep-bars');
    const notesEl = el('maya-rep-notes');
    const breakdownEl = el('maya-rep-breakdown');

    if (scoreEl) scoreEl.textContent = `${report.overallScore}%`;
    if (tierEl) tierEl.textContent = report.tier;
    if (sumEl) sumEl.textContent = report.summary;
    if (metaEl) {
      metaEl.innerHTML = `
        <span><strong>${report.completedTurns}/${report.totalTurns}</strong> turns</span>
        <span><strong>${report.totalWords}</strong> words</span>
        <span><strong>${formatClock(report.elapsedSeconds)}</strong> elapsed</span>
        <span><strong>${report.totalFillers}</strong> fillers</span>
        <span><strong>${report.avgWpm ? `${report.avgWpm} WPM` : 'Typed'}</strong> pace</span>
      `;
    }

    if (barsEl) {
      const items = [
        { label: 'Completeness & Detail', value: report.metrics.completenessPct, color: 'var(--sky)' },
        { label: 'Topic Keyword Coverage', value: report.metrics.keywordPct, color: 'var(--lilac)' },
        { label: 'Sentence Quality & Cleanliness', value: report.metrics.qualityPct, color: 'var(--sage)' },
        { label: 'Politeness & Engagement', value: report.metrics.engagementPct, color: 'var(--gold)' },
      ];
      barsEl.innerHTML = items
        .map(
          (m) => `
        <div class="maya-metric-row">
          <div class="maya-metric-head"><span>${esc(m.label)}</span><strong>${m.value}%</strong></div>
          <div class="maya-metric-track"><div class="maya-metric-fill" style="width:${m.value}%;background:${m.color}"></div></div>
        </div>`
        )
        .join('');
    }

    if (notesEl) {
      notesEl.innerHTML = `
        <div class="maya-note-card is-good">
          <h4>Strengths</h4>
          <ul>${(report.strengths.length ? report.strengths : ['Showed up and practised speaking aloud.']).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        </div>
        <div class="maya-note-card is-next">
          <h4>Focus Next Time</h4>
          <ul>${(report.improvements.length ? report.improvements : ['Try the Work Check-in scenario next!']).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        </div>
      `;
    }

    if (breakdownEl) {
      breakdownEl.innerHTML = report.turns
        .map(
          (t, i) => `
        <details class="maya-turn-card" ${i === 0 ? 'open' : ''}>
          <summary>
            <span><strong>Turn ${i + 1}:</strong> ${esc(t.topic)}</span>
            <span class="maya-turn-score ${t.score >= 75 ? 'is-high' : t.score >= 50 ? 'is-mid' : 'is-low'}">${t.score}%</span>
          </summary>
          <div class="maya-turn-detail">
            <p class="maya-td-q"><strong>Maya asked:</strong> ${esc(t.prompt)}</p>
            <p class="maya-td-a"><strong>You said:</strong> ${t.response ? esc(t.response) : '<em>(skipped)</em>'}</p>
            <div class="maya-td-chips">
              ${t.matchedKeywords.map((kw) => `<span class="maya-chip is-hit">✓ ${esc(kw)}</span>`).join('')}
              ${t.missedKeywords.slice(0, 3).map((kw) => `<span class="maya-chip is-miss">+ ${esc(kw)}</span>`).join('')}
              ${t.fillerCount ? `<span class="maya-chip is-warn">${t.fillerCount} filler${t.fillerCount > 1 ? 's' : ''}</span>` : ''}
            </div>
            <p class="maya-td-tip">${esc(t.tip)}</p>
          </div>
        </details>`
        )
        .join('');
    }
  }

  function submitUserReply(text, { usedVoice = false, durationSeconds = 0 } = {}) {
    if (!sessionStarted || sessionFinished || isAdvancing) return;
    const cleaned = String(text || '').trim();
    if (!cleaned) {
      toast?.('Speak into the mic or type a short reply first.');
      return;
    }

    stopRec();
    isAdvancing = true;

    const turn = activeScenario.turns[turnIndex];
    const result = evaluateAvatarTurn(turn, cleaned, { durationSeconds, usedVoice });
    turnResults[turnIndex] = result;

    transcriptLog.push({ role: 'user', text: cleaned, score: result.score });
    if (el('maya-typed-input')) el('maya-typed-input').value = '';
    if (el('maya-hint-box')) el('maya-hint-box').hidden = true;

    if (result.score >= 70) rig.pulseHappy();

    const branchReply = pickScriptedReply(turn, cleaned);
    const nextIdx = turnIndex + 1;

    if (nextIdx >= activeScenario.turns.length) {
      transcriptLog.push({ role: 'maya', topic: 'Wrap-up', text: branchReply });
      renderTurnLog();
      mayaSpeak(branchReply, () => {
        isAdvancing = false;
        finishSession();
      });
    } else {
      const nextTurn = activeScenario.turns[nextIdx];
      const combined = `${branchReply} ${nextTurn.prompt}`;
      turnIndex = nextIdx;
      transcriptLog.push({ role: 'maya', topic: nextTurn.topic, text: combined });
      renderTurnLog();
      renderCurrentPrompt();
      mayaSpeak(combined, () => {
        isAdvancing = false;
      });
    }
  }

  function toggleMic() {
    if (!sessionStarted || sessionFinished) return;
    if (isRecording) {
      const finalTxt = recognizer?.getFinalTranscript() || el('maya-typed-input')?.value || '';
      const dur = (Date.now() - recStartMs) / 1000;
      stopRec();
      if (finalTxt.trim()) {
        submitUserReply(finalTxt, { usedVoice: true, durationSeconds: dur });
      }
      return;
    }

    if (!isRecognitionSupported()) {
      toast?.('Voice input is not supported in this browser — please type your reply below.');
      return;
    }

    rig.stop();
    const rec = createRecognizer({
      lang: 'en-US',
      onInterim: (txt) => {
        if (el('maya-typed-input')) el('maya-typed-input').value = txt;
      },
      onError: (msg) => {
        toast?.(msg);
        stopRec();
      },
      onEnd: () => {
        if (isRecording) {
          const finalTxt = el('maya-typed-input')?.value || '';
          const dur = (Date.now() - recStartMs) / 1000;
          stopRec();
          if (finalTxt.trim()) {
            submitUserReply(finalTxt, { usedVoice: true, durationSeconds: dur });
          }
        }
      },
    });

    if (!rec) return;
    recognizer = rec;
    isRecording = true;
    recStartMs = Date.now();
    rig.setMode('listening');
    setStatus('Listening to you…', 'listening');
    const btn = el('btn-maya-mic');
    if (btn) {
      btn.classList.add('is-recording');
      btn.textContent = 'Stop & Send';
    }
    try {
      rec.start();
    } catch {
      stopRec();
    }
  }

  // Wire events
  el('btn-maya-start')?.addEventListener('click', startSession);
  el('btn-maya-test')?.addEventListener('click', () => {
    mayaSpeak("Hi! I'm Maya. This is a quick lip sync test so you can see my mouth move as I talk. Pretty cool, right?");
  });
  el('btn-maya-replay')?.addEventListener('click', () => {
    const turn = activeScenario.turns[turnIndex];
    if (sessionStarted && !sessionFinished && turn) {
      mayaSpeak(turn.prompt);
    } else {
      mayaSpeak("Hi! I'm Maya. Tap Start Conversation whenever you'd like to practise speaking.");
    }
  });
  el('btn-maya-mute')?.addEventListener('click', (e) => {
    muted = !muted;
    e.currentTarget.textContent = muted ? 'Sound Off' : 'Sound On';
    e.currentTarget.classList.toggle('is-muted', muted);
    if (muted) stopSpeaking();
  });
  el('maya-speed-select')?.addEventListener('change', (e) => {
    avatarRate = Number(e.target.value) || 1.0;
  });
  el('btn-maya-mic')?.addEventListener('click', toggleMic);
  el('btn-maya-send')?.addEventListener('click', () => {
    submitUserReply(el('maya-typed-input')?.value || '', { usedVoice: false });
  });
  el('maya-typed-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitUserReply(e.currentTarget.value, { usedVoice: false });
    }
  });
  el('btn-maya-hint')?.addEventListener('click', () => {
    const box = el('maya-hint-box');
    if (box) box.hidden = !box.hidden;
  });
  el('btn-maya-skip')?.addEventListener('click', () => {
    if (!sessionStarted || sessionFinished) return;
    rig.stop();
    stopRec();
    isAdvancing = false;
    const turn = activeScenario.turns[turnIndex];
    turnResults[turnIndex] = evaluateAvatarTurn(turn, '', { durationSeconds: 0, usedVoice: false });
    if (turnIndex + 1 >= activeScenario.turns.length) {
      finishSession();
    } else {
      turnIndex += 1;
      const next = activeScenario.turns[turnIndex];
      transcriptLog.push({ role: 'maya', topic: next.topic, text: next.prompt });
      renderTurnLog();
      renderCurrentPrompt();
      mayaSpeak(next.prompt);
    }
  });
  el('btn-maya-finish')?.addEventListener('click', () => {
    if (sessionStarted && !sessionFinished) {
      rig.stop();
      finishSession();
    }
  });
  el('btn-maya-restart')?.addEventListener('click', () => resetSession(false));
  el('btn-maya-download')?.addEventListener('click', () => {
    if (!latestReport) return;
    const blob = new Blob([JSON.stringify(latestReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `speakflow-maya-report-${activeScenario.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  el('maya-scenario-picker')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-maya-scenario]');
    if (!btn) return;
    const found = AVATAR_SCENARIOS.find((s) => s.id === btn.dataset.mayaScenario);
    if (found) {
      activeScenario = found;
      resetSession(false);
    }
  });

  el('maya-quick-replies')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick-reply]');
    if (!btn) return;
    submitUserReply(btn.dataset.quickReply, { usedVoice: false });
  });

  // Initial render
  resetSession(false);

  return {
    onShow() {
      renderScenarioPicker();
      renderCurrentPrompt();
      updateClockUI();
      updateControlsVisibility();
    },
    onHide() {
      rig.stop();
      stopRec();
      stopClock();
    },
  };
}

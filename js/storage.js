const STORAGE_KEY = 'speakflow_progress_v1';
const SR_INTERVALS_DAYS = [1, 2, 4, 7, 14, 30];

const DEFAULT_STATE = {
  streak: 0,
  xp: 0,
  lastPracticeDate: null,
  dailyGoalMinutes: 10,
  todayMinutes: 0,
  todayDate: todayKey(),
  totalPracticed: 0,
  phraseStats: {}, // { [phraseId]: { bestScore, attempts, lastScore, lastAt } }
  roleplayStats: {}, // { [roleplayId]: { completed, bestScore, lastAt } }
  lessonProgress: {}, // { [lessonId]: { completed, bestScore, srStage, nextReviewDate, completedAt } }
  recentSessions: [], // [{ id, title, type, score, wpm, date }]
  prefs: {
    rate: 1.0,
    voiceName: '',
    showIpa: true,
    showTips: true,
    nativeLang: 'hi',
  },
  aiConfig: {
    mode: 'auto', // 'auto' | 'worker' | 'custom' | 'builtin'
    endpoint: 'https://api.openai.com/v1/chat/completions',
    apiKey: '',
    model: 'gpt-4o-mini',
  },
};

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addDaysKey(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const state = {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      prefs: {
        ...DEFAULT_STATE.prefs,
        ...(parsed.prefs || {}),
      },
      aiConfig: {
        ...DEFAULT_STATE.aiConfig,
        ...(parsed.aiConfig || {}),
      },
      lessonProgress: parsed.lessonProgress || {},
    };
    const today = todayKey();
    if (state.todayDate !== today) {
      state.todayDate = today;
      state.todayMinutes = 0;
    }
    if (
      state.lastPracticeDate &&
      state.lastPracticeDate !== today &&
      state.lastPracticeDate !== yesterdayKey()
    ) {
      state.streak = 0;
    }
    return state;
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveProgress(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

function touchDailyStreak(state, minutesAdded) {
  const today = todayKey();
  if (state.todayDate !== today) {
    state.todayDate = today;
    state.todayMinutes = 0;
  }
  if (state.lastPracticeDate !== today) {
    state.streak = state.lastPracticeDate === yesterdayKey() ? state.streak + 1 : 1;
    state.lastPracticeDate = today;
  }
  state.todayMinutes = Math.round((state.todayMinutes + minutesAdded) * 10) / 10;
  state.totalPracticed += 1;
}

export function recordPractice(state, { phraseId, title, score, wpm, durationSeconds = 30 }) {
  const minutesAdded = Math.max(0.5, Math.round((durationSeconds / 60) * 10) / 10);
  touchDailyStreak(state, minutesAdded);
  state.xp = (state.xp || 0) + (score >= 80 ? 15 : 10);

  const prev = state.phraseStats[phraseId] || { bestScore: 0, attempts: 0, lastScore: 0, lastAt: null };
  state.phraseStats[phraseId] = {
    bestScore: Math.max(prev.bestScore, score),
    attempts: prev.attempts + 1,
    lastScore: score,
    lastAt: new Date().toISOString(),
  };

  state.recentSessions = [
    {
      id: phraseId,
      title,
      type: 'phrase',
      score,
      wpm: wpm || null,
      date: new Date().toISOString(),
    },
    ...state.recentSessions,
  ].slice(0, 14);

  saveProgress(state);
  return state;
}

export function recordLessonComplete(state, { lessonId, title, score, xp = 50 }) {
  touchDailyStreak(state, 3.0);
  state.xp = (state.xp || 0) + xp;

  const prev = state.lessonProgress[lessonId] || { completed: 0, bestScore: 0, srStage: 0 };
  const nextStage = Math.min(SR_INTERVALS_DAYS.length - 1, prev.completed ? prev.srStage + 1 : 0);
  const daysUntilReview = SR_INTERVALS_DAYS[nextStage];

  state.lessonProgress[lessonId] = {
    completed: prev.completed + 1,
    bestScore: Math.max(prev.bestScore, score),
    srStage: nextStage,
    nextReviewDate: addDaysKey(daysUntilReview),
    completedAt: new Date().toISOString(),
  };

  state.recentSessions = [
    {
      id: lessonId,
      title,
      type: 'lesson',
      score,
      wpm: null,
      date: new Date().toISOString(),
    },
    ...state.recentSessions,
  ].slice(0, 14);

  saveProgress(state);
  return { state, nextStage, daysUntilReview };
}

export function getDueLessons(state, lessons) {
  const today = todayKey();
  return lessons.filter((lesson) => {
    const prog = state.lessonProgress?.[lesson.id];
    return prog && prog.completed > 0 && prog.nextReviewDate && prog.nextReviewDate <= today;
  });
}

export function recordRoleplayComplete(state, { roleplayId, title, score }) {
  touchDailyStreak(state, 2.5);
  state.xp = (state.xp || 0) + 40;

  const prev = state.roleplayStats[roleplayId] || { completed: 0, bestScore: 0, lastAt: null };
  state.roleplayStats[roleplayId] = {
    completed: prev.completed + 1,
    bestScore: Math.max(prev.bestScore, score),
    lastAt: new Date().toISOString(),
  };

  state.recentSessions = [
    {
      id: roleplayId,
      title,
      type: 'roleplay',
      score,
      wpm: null,
      date: new Date().toISOString(),
    },
    ...state.recentSessions,
  ].slice(0, 14);

  saveProgress(state);
  return state;
}

export function resetProgress() {
  const fresh = structuredClone(DEFAULT_STATE);
  saveProgress(fresh);
  return fresh;
}

export function exportProgressJson(state) {
  const safeCopy = structuredClone(state);
  if (safeCopy.aiConfig) safeCopy.aiConfig.apiKey = '';
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'SpeakFlow',
      data: safeCopy,
    },
    null,
    2
  );
}

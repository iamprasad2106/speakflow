const STORAGE_KEY = 'speakflow_progress_v1';

const DEFAULT_STATE = {
  streak: 0,
  lastPracticeDate: null,
  dailyGoalMinutes: 10,
  todayMinutes: 0,
  todayDate: todayKey(),
  totalPracticed: 0,
  phraseStats: {}, // { [phraseId]: { bestScore, attempts, lastScore, lastAt } }
  roleplayStats: {}, // { [roleplayId]: { completed, bestScore, lastAt } }
  recentSessions: [], // [{ id, title, type, score, wpm, date }]
  prefs: {
    rate: 1.0,
    voiceName: '',
    showIpa: true,
    showTips: true,
  },
};

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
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

export function recordPractice(state, { phraseId, title, score, wpm, durationSeconds = 30 }) {
  const today = todayKey();
  if (state.todayDate !== today) {
    state.todayDate = today;
    state.todayMinutes = 0;
  }
  if (state.lastPracticeDate !== today) {
    state.streak = state.lastPracticeDate === yesterdayKey() ? state.streak + 1 : 1;
    state.lastPracticeDate = today;
  }

  const minutesAdded = Math.max(0.5, Math.round((durationSeconds / 60) * 10) / 10);
  state.todayMinutes = Math.round((state.todayMinutes + minutesAdded) * 10) / 10;
  state.totalPracticed += 1;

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
  ].slice(0, 12);

  saveProgress(state);
  return state;
}

export function recordRoleplayComplete(state, { roleplayId, title, score }) {
  const today = todayKey();
  if (state.todayDate !== today) {
    state.todayDate = today;
    state.todayMinutes = 0;
  }
  if (state.lastPracticeDate !== today) {
    state.streak = state.lastPracticeDate === yesterdayKey() ? state.streak + 1 : 1;
    state.lastPracticeDate = today;
  }

  state.todayMinutes = Math.round((state.todayMinutes + 2.5) * 10) / 10;
  state.totalPracticed += 1;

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
  ].slice(0, 12);

  saveProgress(state);
  return state;
}

export function resetProgress() {
  const fresh = structuredClone(DEFAULT_STATE);
  saveProgress(fresh);
  return fresh;
}

export function exportProgressJson(state) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'SpeakFlow',
      data: state,
    },
    null,
    2
  );
}

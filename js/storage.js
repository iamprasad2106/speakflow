const STORAGE_KEY = 'speakflow_progress_v1';
const SR_INTERVALS_DAYS = [1, 2, 4, 7, 14, 30];

export const LESSON_STEP_COUNT = 4;
export const LESSON_STEP_NAMES = ['Rule', 'Build', 'Speak', 'Free'];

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

/* ==================== LESSON STEP CHECKPOINTS ==================== */
function clampLessonStep(step) {
  const n = Number(step);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(LESSON_STEP_COUNT - 1, Math.trunc(n)));
}

export function normalizeLessonSteps(steps) {
  const out = new Array(LESSON_STEP_COUNT).fill(false);
  if (Array.isArray(steps)) {
    for (let i = 0; i < LESSON_STEP_COUNT; i += 1) out[i] = Boolean(steps[i]);
  }
  return out;
}

/** Steps that should render as completed for a lesson (current run, or all if already completed). */
export function getLessonStepStates(prog) {
  if (!prog) return new Array(LESSON_STEP_COUNT).fill(false);
  if (prog.inProgress) return normalizeLessonSteps(prog.steps);
  if ((prog.completed || 0) > 0) return new Array(LESSON_STEP_COUNT).fill(true);
  return normalizeLessonSteps(prog.steps);
}

/** Step (0-3) to open when continuing a lesson. Completed lessons without an active run restart at 0. */
export function getLessonResumeStep(prog) {
  if (!prog || !prog.inProgress) return 0;
  return clampLessonStep(prog.currentStep);
}

/**
 * Opens a lesson at the requested step, or resumes the in-progress run when no step is given.
 * Progress is written to localStorage (and cloud, when signed in) immediately.
 */
export function startOrResumeLesson(state, lessonId, explicitStep = null) {
  if (!state.lessonProgress) state.lessonProgress = {};
  const prev = state.lessonProgress[lessonId] || {};
  const wasInProgress = Boolean(prev.inProgress);
  const hasExplicit =
    explicitStep !== null &&
    explicitStep !== undefined &&
    explicitStep !== '' &&
    Number.isFinite(Number(explicitStep));

  const steps = wasInProgress ? normalizeLessonSteps(prev.steps) : normalizeLessonSteps([]);
  let jumbleIndex = wasInProgress ? Math.max(0, Math.trunc(Number(prev.jumbleIndex) || 0)) : 0;
  let speakIndex = wasInProgress ? Math.max(0, Math.trunc(Number(prev.speakIndex) || 0)) : 0;
  const scores = wasInProgress && Array.isArray(prev.scores) ? prev.scores.slice(-50) : [];

  const prevStep = wasInProgress ? clampLessonStep(prev.currentStep) : 0;
  const targetStep = hasExplicit ? clampLessonStep(explicitStep) : prevStep;

  // Jumping into an already-finished step starts that step over (keeps its completed badge)
  if (targetStep !== prevStep) {
    if (targetStep === 1 && steps[1]) jumbleIndex = 0;
    if (targetStep === 2 && steps[2]) speakIndex = 0;
  }

  const prog = {
    ...prev,
    completed: Math.max(0, Number(prev.completed) || 0),
    bestScore: Math.max(0, Number(prev.bestScore) || 0),
    srStage: Math.max(0, Number(prev.srStage) || 0),
    nextReviewDate: prev.nextReviewDate || null,
    completedAt: prev.completedAt || null,
    steps,
    currentStep: targetStep,
    jumbleIndex,
    speakIndex,
    scores,
    inProgress: true,
    updatedAt: new Date().toISOString(),
  };
  state.lessonProgress[lessonId] = prog;
  saveProgress(state);
  return { ...prog, steps: [...steps], scores: [...scores] };
}

/** Saves mid-lesson position (current step, jumble/speak index, collected scores). */
export function saveLessonCheckpoint(state, lessonId, patch = {}) {
  if (!state.lessonProgress) state.lessonProgress = {};
  const prev = state.lessonProgress[lessonId] || {};
  const next = {
    completed: 0,
    bestScore: 0,
    srStage: 0,
    nextReviewDate: null,
    completedAt: null,
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (patch.steps) next.steps = normalizeLessonSteps(patch.steps);
  else next.steps = normalizeLessonSteps(prev.steps);
  state.lessonProgress[lessonId] = next;
  saveProgress(state);
  return next;
}

/** Marks one step (0=Rule, 1=Build, 2=Speak, 3=Free) as completed and saves optional checkpoint fields. */
export function markLessonStepDone(state, lessonId, stepIndex, patch = {}) {
  const prev = state.lessonProgress?.[lessonId];
  const steps = normalizeLessonSteps(prev?.steps);
  steps[clampLessonStep(stepIndex)] = true;
  return saveLessonCheckpoint(state, lessonId, { ...patch, steps });
}

export function recordLessonComplete(state, { lessonId, title, score, xp = 50 }) {
  touchDailyStreak(state, 3.0);
  state.xp = (state.xp || 0) + xp;

  const prev = state.lessonProgress[lessonId] || { completed: 0, bestScore: 0, srStage: 0 };
  const prevCompleted = Number(prev.completed) || 0;
  const nextStage = Math.min(SR_INTERVALS_DAYS.length - 1, prevCompleted ? (Number(prev.srStage) || 0) + 1 : 0);
  const daysUntilReview = SR_INTERVALS_DAYS[nextStage];
  const now = new Date().toISOString();

  state.lessonProgress[lessonId] = {
    ...prev,
    completed: prevCompleted + 1,
    bestScore: Math.max(prev.bestScore || 0, score),
    srStage: nextStage,
    nextReviewDate: addDaysKey(daysUntilReview),
    completedAt: now,
    steps: new Array(LESSON_STEP_COUNT).fill(true),
    currentStep: LESSON_STEP_COUNT,
    jumbleIndex: 0,
    speakIndex: 0,
    scores: [],
    inProgress: false,
    updatedAt: now,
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

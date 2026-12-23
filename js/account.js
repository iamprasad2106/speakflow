export async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchSession() {
  return apiRequest('/api/auth/me', { method: 'GET' });
}

export async function registerAccount({ name, email, password, progress }) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password, progress: stripSecrets(progress) }),
  });
}

export async function loginAccount({ email, password }) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function logoutAccount() {
  return apiRequest('/api/auth/logout', { method: 'POST' });
}

export async function pushCloudProgress(progress) {
  return apiRequest('/api/progress', {
    method: 'PUT',
    body: JSON.stringify({ progress: stripSecrets(progress) }),
  });
}

export function stripSecrets(state) {
  if (!state || typeof state !== 'object') return {};
  return {
    streak: state.streak || 0,
    xp: state.xp || 0,
    lastPracticeDate: state.lastPracticeDate || null,
    dailyGoalMinutes: state.dailyGoalMinutes || 10,
    todayMinutes: state.todayMinutes || 0,
    todayDate: state.todayDate || '',
    totalPracticed: state.totalPracticed || 0,
    phraseStats: state.phraseStats || {},
    roleplayStats: state.roleplayStats || {},
    lessonProgress: state.lessonProgress || {},
    recentSessions: (state.recentSessions || []).slice(0, 20),
    prefs: state.prefs || {},
  };
}

/**
 * Safely merges local guest/offline progress with cloud progress so neither side loses work.
 */
export function mergeProgress(local, remote) {
  if (!remote || typeof remote !== 'object') return local;
  const merged = structuredClone(local);

  merged.xp = Math.max(local.xp || 0, remote.xp || 0);
  merged.totalPracticed = Math.max(local.totalPracticed || 0, remote.totalPracticed || 0);

  if (remote.lastPracticeDate && (!local.lastPracticeDate || remote.lastPracticeDate >= local.lastPracticeDate)) {
    merged.lastPracticeDate = remote.lastPracticeDate;
    merged.streak = Math.max(local.streak || 0, remote.streak || 0);
  } else {
    merged.streak = Math.max(local.streak || 0, remote.streak || 0);
  }

  if (remote.todayDate === local.todayDate) {
    merged.todayMinutes = Math.max(local.todayMinutes || 0, remote.todayMinutes || 0);
  } else if (remote.todayDate && remote.todayDate > (local.todayDate || '')) {
    merged.todayDate = remote.todayDate;
    merged.todayMinutes = remote.todayMinutes || 0;
  }

  merged.dailyGoalMinutes = remote.dailyGoalMinutes || local.dailyGoalMinutes || 10;

  // Phrase stats
  const phraseStats = { ...(local.phraseStats || {}) };
  for (const [id, rStat] of Object.entries(remote.phraseStats || {})) {
    const lStat = phraseStats[id];
    if (!lStat) {
      phraseStats[id] = rStat;
    } else {
      phraseStats[id] = {
        bestScore: Math.max(lStat.bestScore || 0, rStat.bestScore || 0),
        attempts: Math.max(lStat.attempts || 0, rStat.attempts || 0),
        lastScore: (rStat.lastAt || '') >= (lStat.lastAt || '') ? rStat.lastScore : lStat.lastScore,
        lastAt: (rStat.lastAt || '') >= (lStat.lastAt || '') ? rStat.lastAt : lStat.lastAt,
      };
    }
  }
  merged.phraseStats = phraseStats;

  // Roleplay stats
  const roleplayStats = { ...(local.roleplayStats || {}) };
  for (const [id, rStat] of Object.entries(remote.roleplayStats || {})) {
    const lStat = roleplayStats[id];
    if (!lStat) {
      roleplayStats[id] = rStat;
    } else {
      roleplayStats[id] = {
        completed: Math.max(lStat.completed || 0, rStat.completed || 0),
        bestScore: Math.max(lStat.bestScore || 0, rStat.bestScore || 0),
        lastAt: (rStat.lastAt || '') >= (lStat.lastAt || '') ? rStat.lastAt : lStat.lastAt,
      };
    }
  }
  merged.roleplayStats = roleplayStats;

  // Lesson progress (spaced repetition + per-step checkpoints)
  const lessonProgress = { ...(local.lessonProgress || {}) };
  const normalizeSteps = (steps) => {
    const out = [false, false, false, false];
    if (Array.isArray(steps)) for (let i = 0; i < out.length; i += 1) out[i] = Boolean(steps[i]);
    return out;
  };
  for (const [id, rStat] of Object.entries(remote.lessonProgress || {})) {
    const lStat = lessonProgress[id];
    if (!lStat) {
      lessonProgress[id] = rStat;
    } else {
      const pickRemote =
        (rStat.updatedAt || rStat.completedAt || '') >= (lStat.updatedAt || lStat.completedAt || '');
      const newer = pickRemote ? rStat : lStat;
      const older = pickRemote ? lStat : rStat;
      lessonProgress[id] = {
        completed: Math.max(lStat.completed || 0, rStat.completed || 0),
        bestScore: Math.max(lStat.bestScore || 0, rStat.bestScore || 0),
        srStage: Math.max(lStat.srStage || 0, rStat.srStage || 0),
        nextReviewDate: newer.nextReviewDate ?? older.nextReviewDate ?? null,
        completedAt: newer.completedAt ?? older.completedAt ?? null,
        steps: normalizeSteps(newer.steps ?? older.steps),
        currentStep: Number.isInteger(newer.currentStep) ? newer.currentStep : 0,
        jumbleIndex: Number.isInteger(newer.jumbleIndex) ? newer.jumbleIndex : 0,
        speakIndex: Number.isInteger(newer.speakIndex) ? newer.speakIndex : 0,
        scores: Array.isArray(newer.scores) ? newer.scores.slice(-50) : [],
        inProgress: Boolean(newer.inProgress),
        updatedAt: newer.updatedAt || older.updatedAt || null,
      };
    }
  }
  merged.lessonProgress = lessonProgress;

  // Deduplicated recent sessions sorted newest-first
  const seen = new Set();
  const combined = [...(local.recentSessions || []), ...(remote.recentSessions || [])]
    .filter((item) => {
      if (!item) return false;
      const key = `${item.id}|${item.date}|${item.score}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 14);
  merged.recentSessions = combined;

  // Keep user prefs from remote only if set, always keep local aiConfig.apiKey strictly local
  merged.prefs = { ...(local.prefs || {}), ...(remote.prefs || {}) };
  merged.aiConfig = local.aiConfig;

  return merged;
}

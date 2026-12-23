import { SCENARIO_CATEGORIES, PHRASES, ROLEPLAYS, PHRASEBOOK } from './data.js';
import {
  loadProgress,
  saveProgress,
  recordPractice,
  recordRoleplayComplete,
  resetProgress,
  exportProgressJson,
} from './storage.js';
import { evaluateAttempt, evaluateRoleplayTurn } from './scoring.js';
import {
  isRecognitionSupported,
  isSynthesisSupported,
  getEnglishVoices,
  speakText,
  stopSpeaking,
  createRecognizer,
} from './speech.js';

const progress = loadProgress();

const appState = {
  view: 'studio',
  studioCategory: 'all',
  studioIndex: 0,
  libraryCategory: 'all',
  libraryQuery: '',
  isRecordingStudio: false,
  studioRecognizer: null,
  studioStartTime: 0,
  isSpeaking: false,
  roleplayId: ROLEPLAYS[0].id,
  rpTurnIndex: 0,
  rpHistory: [],
  rpScores: [],
  rpFinished: false,
  isRecordingRp: false,
  rpRecognizer: null,
  toastTimer: null,
};

const $ = (id) => document.getElementById(id);

function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(appState.toastTimer);
  appState.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3000);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFilteredPhrases() {
  if (appState.studioCategory === 'all') return PHRASES;
  return PHRASES.filter((p) => p.category === appState.studioCategory);
}

function getCurrentPhrase() {
  const list = getFilteredPhrases();
  if (!list.length) return PHRASES[0];
  appState.studioIndex = ((appState.studioIndex % list.length) + list.length) % list.length;
  return list[appState.studioIndex];
}

function getCurrentRoleplay() {
  return ROLEPLAYS.find((r) => r.id === appState.roleplayId) || ROLEPLAYS[0];
}

function stopAllAudio() {
  stopSpeaking();
  appState.isSpeaking = false;
  $('listen-label').textContent = 'Listen';
  if (appState.studioRecognizer && appState.isRecordingStudio) {
    appState.studioRecognizer.stop();
  }
  if (appState.rpRecognizer && appState.isRecordingRp) {
    appState.rpRecognizer.stop();
  }
}

/* Header & Support */
function renderHeaderMeta() {
  $('streak-count').textContent = progress.streak;
  $('today-mins').textContent = Number(progress.todayMinutes).toFixed(progress.todayMinutes % 1 === 0 ? 0 : 1);
  $('goal-mins').textContent = progress.dailyGoalMinutes;
}

function populateVoices() {
  const select = $('voice-select');
  const voices = getEnglishVoices();
  const current = progress.prefs.voiceName;
  select.innerHTML = '<option value="">Default English voice</option>';
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.name === current) opt.selected = true;
    select.appendChild(opt);
  });
}

function renderSupportIndicator() {
  const rec = isRecognitionSupported();
  const syn = isSynthesisSupported();
  if (rec && syn) {
    $('support-indicator').textContent = 'Voice playback and microphone practice ready';
  } else if (syn) {
    $('support-indicator').textContent = 'Audio ready · Typed mode enabled (no SpeechRecognition in this browser)';
    $('studio-typed-drawer').hidden = false;
  } else {
    $('support-indicator').textContent = 'Typed practice mode active';
    $('studio-typed-drawer').hidden = false;
  }
}

/* View Switching */
function switchView(view) {
  stopAllAudio();
  appState.view = view;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === view);
  });
  document.querySelectorAll('.view').forEach((sec) => {
    const match = sec.id === `view-${view}`;
    sec.hidden = !match;
    sec.classList.toggle('is-active', match);
  });
  if (view === 'progress') renderProgress();
  if (view === 'library') renderLibrary();
  if (view === 'roleplay') renderRoleplay();
  if (view === 'studio') renderStudio();
}

/* Studio */
function renderStudioFilters() {
  const host = $('studio-filters');
  host.innerHTML = SCENARIO_CATEGORIES.map(
    (cat) => `
      <button
        type="button"
        class="filter-chip ${appState.studioCategory === cat.id ? 'is-active' : ''}"
        data-cat="${cat.id}"
        role="tab"
        aria-selected="${appState.studioCategory === cat.id}"
      >${escapeHtml(cat.label)}</button>
    `
  ).join('');
  host.querySelectorAll('.filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopAllAudio();
      appState.studioCategory = btn.dataset.cat;
      appState.studioIndex = 0;
      $('studio-feedback').hidden = true;
      renderStudio();
    });
  });
}

function renderStudio() {
  renderStudioFilters();
  const list = getFilteredPhrases();
  const phrase = getCurrentPhrase();
  const stat = progress.phraseStats[phrase.id];

  $('phrase-category').textContent = phrase.category;
  $('phrase-level').textContent = phrase.level;
  $('phrase-title').textContent = phrase.title;
  $('phrase-text').textContent = phrase.text;
  $('phrase-ipa').textContent = phrase.ipa;
  $('phrase-stress').textContent = `Stress: ${phrase.stress}`;
  $('phrase-tip').textContent = phrase.tip;

  if (stat && stat.bestScore > 0) {
    $('phrase-best').hidden = false;
    $('phrase-best').textContent = `Best ${stat.bestScore}%`;
  } else {
    $('phrase-best').hidden = true;
  }

  $('phrase-index').textContent = `${appState.studioIndex + 1} / ${list.length}`;
  $('studio-progress-fill').style.width = `${((appState.studioIndex + 1) / list.length) * 100}%`;

  const showHints = progress.prefs.showIpa;
  $('phrase-guides').hidden = !showHints;
  $('phrase-tip-box').hidden = !showHints;
  $('btn-toggle-guides').classList.toggle('is-active', showHints);

  document.querySelectorAll('.speed-btn').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.rate) === Number(progress.prefs.rate));
  });
}

function playStudioPhrase() {
  if (appState.isSpeaking) {
    stopSpeaking();
    appState.isSpeaking = false;
    $('listen-label').textContent = 'Listen';
    return;
  }
  const phrase = getCurrentPhrase();
  speakText(phrase.text, {
    rate: progress.prefs.rate,
    voiceName: progress.prefs.voiceName,
    onStart: () => {
      appState.isSpeaking = true;
      $('listen-label').textContent = 'Stop';
    },
    onEnd: () => {
      appState.isSpeaking = false;
      $('listen-label').textContent = 'Listen';
    },
    onError: (msg) => showToast(msg),
  });
}

function displayStudioResult(transcript, durationSeconds = 0) {
  const phrase = getCurrentPhrase();
  const result = evaluateAttempt(phrase.text, transcript, durationSeconds, phrase.targetWpm);

  $('studio-feedback').hidden = false;
  $('fb-score').textContent = `${result.score}%`;
  $('fb-score').style.color =
    result.score >= 80 ? 'var(--sage)' : result.score >= 55 ? 'var(--amber)' : 'var(--miss)';

  if (result.wpm) {
    $('fb-wpm-block').hidden = false;
    $('fb-wpm').textContent = `${result.wpm}`;
    $('fb-pace').textContent = `${result.paceLabel} (wpm)`;
  } else {
    $('fb-wpm-block').hidden = true;
  }

  $('fb-coaching').textContent = result.feedback;
  $('fb-tokens').innerHTML = result.tokens
    .map(
      (t) =>
        `<span class="token token-${t.status}" title="${
          t.spoken ? `Heard: ${escapeHtml(t.spoken)}` : 'Not heard'
        }">${escapeHtml(t.word)}</span>`
    )
    .join('');
  $('fb-transcript').textContent = transcript;

  recordPractice(progress, {
    phraseId: phrase.id,
    title: phrase.title,
    score: result.score,
    wpm: result.wpm,
    durationSeconds: Math.max(20, Math.round(durationSeconds || 25)),
  });
  renderHeaderMeta();

  const stat = progress.phraseStats[phrase.id];
  if (stat) {
    $('phrase-best').hidden = false;
    $('phrase-best').textContent = `Best ${stat.bestScore}%`;
  }
}

function toggleStudioRecording() {
  if (!isRecognitionSupported()) {
    $('studio-typed-drawer').hidden = false;
    $('studio-typed-input').focus();
    showToast('Speech recognition unavailable in this browser—use typed check below.');
    return;
  }

  if (appState.isRecordingStudio) {
    appState.studioRecognizer?.stop();
    return;
  }

  stopSpeaking();
  $('listen-label').textContent = 'Listen';

  const rec = createRecognizer({
    onInterim: (text) => {
      $('studio-status').textContent = text ? `Hearing: "${text}"` : 'Listening—speak the phrase aloud...';
    },
    onError: (msg) => {
      showToast(msg);
      $('studio-status').textContent = msg;
    },
    onEnd: (finalText) => {
      const elapsed = (Date.now() - appState.studioStartTime) / 1000;
      appState.isRecordingStudio = false;
      $('btn-record').classList.remove('is-recording');
      $('record-label').textContent = 'Start speaking';
      $('studio-waveform').classList.remove('is-active');
      if (finalText) {
        $('studio-status').textContent = 'Nice take! Review the word match below or try again.';
        displayStudioResult(finalText, elapsed);
      } else {
        $('studio-status').textContent = 'No words captured yet. Click Start speaking and try again.';
      }
    },
  });

  appState.studioRecognizer = rec;
  appState.studioStartTime = Date.now();
  appState.isRecordingStudio = true;
  $('btn-record').classList.add('is-recording');
  $('record-label').textContent = 'Stop & score';
  $('studio-waveform').classList.add('is-active');
  $('studio-status').textContent = 'Listening—speak naturally, then click Stop & score.';
  try {
    rec.start();
  } catch {
    appState.isRecordingStudio = false;
    $('btn-record').classList.remove('is-recording');
    $('record-label').textContent = 'Start speaking';
    $('studio-waveform').classList.remove('is-active');
  }
}

/* Roleplay */
function startRoleplay(id) {
  stopAllAudio();
  appState.roleplayId = id;
  appState.rpTurnIndex = 0;
  appState.rpScores = [];
  appState.rpFinished = false;
  const rp = getCurrentRoleplay();
  appState.rpHistory = [
    {
      speaker: 'partner',
      author: rp.partnerName,
      text: rp.turns[0].partner,
    },
  ];
  $('rp-input').value = '';
  $('rp-hint-text').hidden = true;
  $('rp-sample-text').hidden = true;
  renderRoleplay();
}

function renderRoleplayPicker() {
  const host = $('roleplay-picker');
  host.innerHTML = ROLEPLAYS.map((rp) => {
    const stat = progress.roleplayStats[rp.id];
    const badge = stat ? `Best ${stat.bestScore}%` : rp.level;
    return `
      <button type="button" class="rp-card ${rp.id === appState.roleplayId ? 'is-active' : ''}" data-rp-id="${rp.id}">
        <div class="rp-card-top">
          <span class="meta-category">${escapeHtml(rp.category)}</span>
          <span class="meta-level">${escapeHtml(badge)}</span>
        </div>
        <div class="rp-card-title">${escapeHtml(rp.title)}</div>
        <div class="rp-card-desc">${escapeHtml(rp.summary)}</div>
      </button>
    `;
  }).join('');

  host.querySelectorAll('.rp-card').forEach((card) => {
    card.addEventListener('click', () => startRoleplay(card.dataset.rpId));
  });
}

function renderRoleplay() {
  const rp = getCurrentRoleplay();
  if (appState.rpHistory.length === 0) {
    appState.rpHistory.push({ speaker: 'partner', author: rp.partnerName, text: rp.turns[0].partner });
  }
  renderRoleplayPicker();

  $('rp-category').textContent = rp.category;
  $('rp-title').textContent = rp.title;
  $('rp-partner').textContent = `With ${rp.partnerName} · ${rp.partnerRole}`;
  $('rp-turn-badge').textContent = appState.rpFinished
    ? 'Completed'
    : `Turn ${appState.rpTurnIndex + 1} of ${rp.turns.length}`;

  const feed = $('rp-feed');
  feed.innerHTML = appState.rpHistory
    .map((msg, idx) => {
      const isPartner = msg.speaker === 'partner';
      return `
        <div class="bubble-wrap ${isPartner ? 'is-partner' : 'is-user'}">
          <span class="bubble-author">
            ${escapeHtml(msg.author)}
            ${isPartner ? `<button type="button" class="play-mini" data-play-idx="${idx}">Play audio</button>` : ''}
          </span>
          <div class="bubble">${escapeHtml(msg.text)}</div>
          ${msg.feedback ? `<div class="turn-feedback">Score ${msg.score}% · ${escapeHtml(msg.feedback)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  feed.querySelectorAll('.play-mini').forEach((btn) => {
    btn.addEventListener('click', () => {
      const msg = appState.rpHistory[Number(btn.dataset.playIdx)];
      if (msg) {
        speakText(msg.text, { rate: progress.prefs.rate, voiceName: progress.prefs.voiceName });
      }
    });
  });

  if (appState.rpFinished) {
    $('rp-composer').hidden = true;
    $('rp-complete').hidden = false;
    const avg = Math.round(appState.rpScores.reduce((a, b) => a + b, 0) / Math.max(1, appState.rpScores.length));
    $('rp-final-score').textContent = `${avg}%`;
    $('rp-final-copy').textContent =
      avg >= 80
        ? `Confident, natural conversation with ${rp.partnerName}! Ready to try another scenario?`
        : `Good practice with ${rp.partnerName}. Try one more run without hints to build speed.`;
  } else {
    $('rp-composer').hidden = false;
    $('rp-complete').hidden = true;
    const turn = rp.turns[appState.rpTurnIndex];
    $('rp-hint-text').textContent = turn.hint;
    $('rp-sample-text').textContent = `Sample: "${turn.sample}"`;
  }
}

function submitRoleplayReply() {
  const text = $('rp-input').value.trim();
  if (!text) {
    showToast('Speak or type a response first.');
    return;
  }
  const rp = getCurrentRoleplay();
  const turn = rp.turns[appState.rpTurnIndex];
  const evaluation = evaluateRoleplayTurn(text, turn.keywords);

  appState.rpScores.push(evaluation.score);
  appState.rpHistory.push({
    speaker: 'user',
    author: 'You',
    text,
    score: evaluation.score,
    feedback: evaluation.feedback,
  });

  $('rp-input').value = '';
  $('rp-hint-text').hidden = true;
  $('rp-sample-text').hidden = true;

  if (appState.rpTurnIndex + 1 < rp.turns.length) {
    appState.rpTurnIndex += 1;
    const nextPartnerLine = rp.turns[appState.rpTurnIndex].partner;
    appState.rpHistory.push({
      speaker: 'partner',
      author: rp.partnerName,
      text: nextPartnerLine,
    });
    renderRoleplay();
    speakText(nextPartnerLine, { rate: progress.prefs.rate, voiceName: progress.prefs.voiceName });
  } else {
    appState.rpFinished = true;
    const avg = Math.round(appState.rpScores.reduce((a, b) => a + b, 0) / appState.rpScores.length);
    recordRoleplayComplete(progress, { roleplayId: rp.id, title: rp.title, score: avg });
    renderHeaderMeta();
    renderRoleplay();
  }
}

function toggleRoleplayRecording() {
  if (!isRecognitionSupported()) {
    showToast('Microphone transcription unavailable in this browser—type your reply above.');
    $('rp-input').focus();
    return;
  }
  if (appState.isRecordingRp) {
    appState.rpRecognizer?.stop();
    return;
  }
  stopSpeaking();
  const rec = createRecognizer({
    onInterim: (text) => {
      $('rp-input').value = text;
    },
    onError: (msg) => showToast(msg),
    onEnd: (finalText) => {
      appState.isRecordingRp = false;
      $('btn-rp-record').classList.remove('is-recording');
      $('rp-record-label').textContent = 'Speak';
      if (finalText) $('rp-input').value = finalText;
      $('rp-status').textContent = 'Edit if needed, then click Send reply.';
    },
  });
  appState.rpRecognizer = rec;
  appState.isRecordingRp = true;
  $('btn-rp-record').classList.add('is-recording');
  $('rp-record-label').textContent = 'Stop';
  $('rp-status').textContent = 'Listening to your reply...';
  try {
    rec.start();
  } catch {
    appState.isRecordingRp = false;
    $('btn-rp-record').classList.remove('is-recording');
    $('rp-record-label').textContent = 'Speak';
  }
}

/* Library */
function renderLibraryFilters() {
  const host = $('library-filters');
  host.innerHTML = SCENARIO_CATEGORIES.map(
    (cat) => `
      <button
        type="button"
        class="filter-chip ${appState.libraryCategory === cat.id ? 'is-active' : ''}"
        data-cat="${cat.id}"
        role="tab"
        aria-selected="${appState.libraryCategory === cat.id}"
      >${escapeHtml(cat.label)}</button>
    `
  ).join('');
  host.querySelectorAll('.filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.libraryCategory = btn.dataset.cat;
      renderLibrary();
    });
  });
}

function renderLibrary() {
  renderLibraryFilters();
  const q = appState.libraryQuery.trim().toLowerCase();
  const items = PHRASEBOOK.filter((item) => {
    const catOk = appState.libraryCategory === 'all' || item.category === appState.libraryCategory;
    const textOk =
      !q ||
      item.basic.toLowerCase().includes(q) ||
      item.natural.toLowerCase().includes(q) ||
      item.note.toLowerCase().includes(q);
    return catOk && textOk;
  });

  const host = $('library-list');
  if (!items.length) {
    host.innerHTML = '<p class="empty-state">No expressions match your search yet.</p>';
    return;
  }

  host.innerHTML = items
    .map(
      (item) => `
        <article class="lib-card">
          <div>
            <span class="meta-category">${escapeHtml(item.category)}</span>
            <p class="lib-basic">${escapeHtml(item.basic)}</p>
            <p class="lib-natural">“${escapeHtml(item.natural)}”</p>
            <p class="lib-note">${escapeHtml(item.note)}</p>
          </div>
          <div class="lib-actions">
            <button type="button" class="text-link-btn" data-say="${escapeHtml(item.natural)}">Listen</button>
            <button type="button" class="icon-btn" data-jump-cat="${escapeHtml(item.category)}">Practice category →</button>
          </div>
        </article>
      `
    )
    .join('');

  host.querySelectorAll('[data-say]').forEach((btn) => {
    btn.addEventListener('click', () => {
      speakText(btn.dataset.say, { rate: progress.prefs.rate, voiceName: progress.prefs.voiceName });
    });
  });
  host.querySelectorAll('[data-jump-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.studioCategory = btn.dataset.jumpCat;
      appState.studioIndex = 0;
      $('studio-feedback').hidden = true;
      switchView('studio');
    });
  });
}

/* Progress */
function renderProgress() {
  const goal = progress.dailyGoalMinutes;
  const mins = progress.todayMinutes;
  const ratio = Math.min(1, mins / Math.max(1, goal));
  const circumference = 2 * Math.PI * 50;

  $('daily-goal-select').value = String(goal);
  $('goal-ring-circle').style.strokeDashoffset = String(circumference * (1 - ratio));
  $('ring-mins').textContent = Number(mins).toFixed(mins % 1 === 0 ? 0 : 1);
  $('ring-target').textContent = goal;

  $('stat-streak').textContent = `${progress.streak} ${progress.streak === 1 ? 'day' : 'days'}`;
  $('stat-attempts').textContent = String(progress.totalPracticed);

  const scores = Object.values(progress.phraseStats).map((s) => s.bestScore);
  $('stat-avg').textContent = scores.length
    ? `${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}%`
    : '—';

  const mastered = scores.filter((s) => s >= 80).length;
  $('stat-mastered').textContent = `${mastered} / ${PHRASES.length}`;

  // Mastery by scenario
  const cats = SCENARIO_CATEGORIES.filter((c) => c.id !== 'all');
  $('mastery-list').innerHTML = cats
    .map((cat) => {
      const catPhrases = PHRASES.filter((p) => p.category === cat.id);
      const done = catPhrases.filter((p) => (progress.phraseStats[p.id]?.bestScore || 0) >= 80).length;
      const pct = Math.round((done / Math.max(1, catPhrases.length)) * 100);
      return `
        <div class="mastery-row">
          <div class="mastery-row-head">
            <span>${escapeHtml(cat.label)}</span>
            <span>${done} / ${catPhrases.length}</span>
          </div>
          <div class="mastery-bar">
            <div class="mastery-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join('');

  // Recent sessions
  if (!progress.recentSessions.length) {
    $('recent-list').innerHTML = '<p class="empty-state">Complete a speaking drill or roleplay to see your session log here.</p>';
  } else {
    $('recent-list').innerHTML = progress.recentSessions
      .slice(0, 7)
      .map((item) => {
        const d = new Date(item.date);
        const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        return `
          <div class="recent-item">
            <div>
              <div class="recent-title">${escapeHtml(item.title)}</div>
              <div class="recent-meta">${item.type === 'roleplay' ? 'Roleplay' : 'Studio'} · ${label}${item.wpm ? ` · ${item.wpm} wpm` : ''}</div>
            </div>
            <span class="recent-score">${item.score}%</span>
          </div>
        `;
      })
      .join('');
  }
}

/* Events */
function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('brand-home').addEventListener('click', (e) => {
    e.preventDefault();
    switchView('studio');
  });

  $('voice-select').addEventListener('change', (e) => {
    progress.prefs.voiceName = e.target.value;
    saveProgress(progress);
  });

  document.querySelectorAll('.speed-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      progress.prefs.rate = Number(btn.dataset.rate);
      saveProgress(progress);
      document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  $('btn-listen').addEventListener('click', playStudioPhrase);
  $('btn-record').addEventListener('click', toggleStudioRecording);

  $('btn-toggle-guides').addEventListener('click', () => {
    progress.prefs.showIpa = !progress.prefs.showIpa;
    saveProgress(progress);
    renderStudio();
  });

  $('btn-toggle-type').addEventListener('click', () => {
    const drawer = $('studio-typed-drawer');
    drawer.hidden = !drawer.hidden;
    $('btn-toggle-type').classList.toggle('is-active', !drawer.hidden);
    if (!drawer.hidden) $('studio-typed-input').focus();
  });

  $('btn-check-typed').addEventListener('click', () => {
    const text = $('studio-typed-input').value.trim();
    if (!text) {
      showToast('Type a sentence first to check accuracy.');
      return;
    }
    displayStudioResult(text, 0);
  });

  $('btn-prev').addEventListener('click', () => {
    stopAllAudio();
    appState.studioIndex -= 1;
    $('studio-feedback').hidden = true;
    $('studio-typed-input').value = '';
    renderStudio();
  });

  $('btn-next').addEventListener('click', () => {
    stopAllAudio();
    appState.studioIndex += 1;
    $('studio-feedback').hidden = true;
    $('studio-typed-input').value = '';
    renderStudio();
  });

  // Roleplay events
  $('btn-rp-restart').addEventListener('click', () => startRoleplay(appState.roleplayId));
  $('btn-rp-replay').addEventListener('click', () => startRoleplay(appState.roleplayId));
  $('btn-rp-next-scenario').addEventListener('click', () => {
    const idx = ROLEPLAYS.findIndex((r) => r.id === appState.roleplayId);
    const next = ROLEPLAYS[(idx + 1) % ROLEPLAYS.length];
    startRoleplay(next.id);
  });
  $('btn-rp-hint').addEventListener('click', () => {
    $('rp-hint-text').hidden = !$('rp-hint-text').hidden;
  });
  $('btn-rp-sample').addEventListener('click', () => {
    $('rp-sample-text').hidden = !$('rp-sample-text').hidden;
  });
  $('btn-rp-record').addEventListener('click', toggleRoleplayRecording);
  $('btn-rp-send').addEventListener('click', submitRoleplayReply);

  // Library search
  $('library-search').addEventListener('input', (e) => {
    appState.libraryQuery = e.target.value;
    renderLibrary();
  });

  // Progress controls
  $('daily-goal-select').addEventListener('change', (e) => {
    progress.dailyGoalMinutes = Number(e.target.value);
    saveProgress(progress);
    renderHeaderMeta();
    renderProgress();
  });

  $('btn-export-data').addEventListener('click', () => {
    const blob = new Blob([exportProgressJson(progress)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'speakflow-progress.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Progress exported as JSON.');
  });

  $('btn-reset-data').addEventListener('click', () => {
    if (window.confirm('Reset all local speaking progress and streak history?')) {
      const fresh = resetProgress();
      Object.assign(progress, fresh);
      renderHeaderMeta();
      renderProgress();
      renderStudio();
      showToast('Progress reset.');
    }
  });

  // Keyboard shortcuts in Studio
  document.addEventListener('keydown', (e) => {
    if (appState.view !== 'studio') return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggleStudioRecording();
    } else if (e.key.toLowerCase() === 'l') {
      e.preventDefault();
      playStudioPhrase();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      $('btn-next').click();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      $('btn-prev').click();
    }
  });

  if (isSynthesisSupported() && typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }
}

function init() {
  renderHeaderMeta();
  renderSupportIndicator();
  populateVoices();
  bindEvents();
  renderStudio();
}

init();

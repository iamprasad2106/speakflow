import { SCENARIO_CATEGORIES, PHRASES, ROLEPLAYS, PHRASEBOOK } from './data.js?v=20261223m';
import {
  NATIVE_LANGUAGES,
  LESSONS,
  SR_INTERVALS_DAYS,
  getNativeLangMeta,
  getWordOfTheDay,
} from './curriculum.js?v=20261223m';
import { evaluateAttempt, evaluateRoleplayTurn } from './scoring.js?v=20261223m';
import {
  EDGE_VOICES,
  isRecognitionSupported,
  getEdgeVoiceId,
  speakText,
  stopSpeaking,
  createRecognizer,
} from './speech.js?v=20261223m';
import {
  loadProgress,
  saveProgress,
  recordPractice,
  recordLessonComplete,
  getDueLessons,
  recordRoleplayComplete,
  resetProgress,
  exportProgressJson,
  LESSON_STEP_NAMES,
  getLessonStepStates,
  getLessonResumeStep,
  startOrResumeLesson,
  saveLessonCheckpoint,
  markLessonStepDone,
} from './storage.js?v=20261223m';
import { askNovaTutor } from './tutor.js?v=20261223m';
import { initAvatarFeature } from './avatar-convo.js?v=20261223m';

const $ = (id) => document.getElementById(id);

let state = loadProgress();
let currentView = 'home';
let studioCategory = 'all';
let studioIndex = 0;
let libraryCategory = 'all';
let librarySearch = '';

// Active speech recognizers
let studioRec = null;
let studioRecStart = 0;
let rpRec = null;
let tutorRec = null;
let lessonRec = null;
let lessonRecStart = 0;

// Roleplay session
let activeRpId = ROLEPLAYS[0]?.id;
let rpTurnIndex = 0;
let rpTurnScores = [];
let rpHistory = [];

// Tutor chat
let tutorHistory = [];

// Lesson player state
let activeLesson = null;
let lessonStep = 0; // 0=Rule, 1=Jumble, 2=Speak, 3=Free, 4=Done
let jumbleIndex = 0;
let jumblePicked = []; // indices into currentShuffled
let jumbleShuffled = [];
let speakIndex = 0;
let lessonScores = [];

function toast(msg, ms = 2600) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.hidden = true;
  }, ms);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nativeLang() {
  return state.prefs.nativeLang || 'hi';
}

function speak(text, opts = {}) {
  speakText(text, {
    rate: state.prefs.rate || 1.0,
    voiceName: state.prefs.voiceName || '',
    onError: (m) => toast(m),
    ...opts,
  });
}

/* ==================== HEADER & NAVIGATION ==================== */
function renderHeaderMeta() {
  if ($('streak-count')) $('streak-count').textContent = state.streak || 0;
  if ($('xp-count')) $('xp-count').textContent = state.xp || 0;
  if ($('hero-streak-stat')) $('hero-streak-stat').textContent = `${state.streak || 0}d`;
  if ($('hero-xp-stat')) $('hero-xp-stat').textContent = state.xp || 0;

  const sel = $('native-lang-select');
  if (!sel.options.length) {
    NATIVE_LANGUAGES.forEach((l) => {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = `${l.native} (${l.name})`;
      sel.appendChild(opt);
    });
  }
  sel.value = nativeLang();
}

let avatarFeature = null;

function setView(viewName) {
  if (currentView === 'avatar' && viewName !== 'avatar') {
    avatarFeature?.onHide?.();
  }
  currentView = viewName;
  document.body.classList.toggle('view-roleplay-active', viewName === 'roleplay');
  stopSpeaking();
  stopAllRecognizers();

  document.querySelectorAll('.view').forEach((v) => {
    v.hidden = v.id !== `view-${viewName}`;
    v.classList.toggle('is-active', v.id === `view-${viewName}`);
  });
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === viewName);
  });

  if (viewName === 'home') renderHome();
  if (viewName === 'path') {
    if (!activeLesson) renderPathMap();
  }
  if (viewName === 'avatar') avatarFeature?.onShow?.();
  if (viewName === 'tutor') renderAiModeBadge();
  if (viewName === 'roleplay') renderRoleplayPicker();
  if (viewName === 'studio') {
    renderStudioPhrase();
    renderLibrary();
  }
  if (viewName === 'progress') renderProgress();

  if (window.innerWidth < 810) {
    window.scrollTo(0, 0);
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function stopAllRecognizers() {
  [studioRec, rpRec, tutorRec, lessonRec].forEach((r) => {
    if (r) {
      try { r.stop(); } catch {}
    }
  });
  studioRec = rpRec = tutorRec = lessonRec = null;
  $('btn-record')?.classList.remove('is-recording');
  $('studio-waveform')?.classList.remove('is-active');
  if ($('record-label')) $('record-label').textContent = 'Start speaking';
  $('btn-rp-record')?.classList.remove('is-recording');
  if ($('rp-record-label')) $('rp-record-label').textContent = 'Speak';
  $('btn-tutor-record')?.classList.remove('is-recording');
  if ($('tutor-record-label')) $('tutor-record-label').textContent = 'Speak';
}

function setNativeLanguage(langId) {
  state.prefs.nativeLang = langId;
  saveProgress(state);
  renderHeaderMeta();
  renderHome();
  if (currentView === 'path') {
    if (activeLesson) renderLessonStep();
    else renderPathMap();
  }
  toast(`Language set to ${getNativeLangMeta(langId).name}`);
}

/* ==================== HOME VIEW ==================== */
function renderHome() {
  const lang = getNativeLangMeta(nativeLang());
  $('home-greeting').textContent = lang.greeting;
  $('home-lang-name').textContent = lang.name;

  const goal = state.dailyGoalMinutes || 10;
  const mins = Math.min(goal, Math.round((state.todayMinutes || 0) * 10) / 10);
  $('home-today-mins').textContent = state.todayMinutes || 0;
  $('home-goal-mins').textContent = goal;
  $('home-goal-bar').style.width = `${Math.min(100, Math.round((mins / goal) * 100))}%`;

  const completedCount = LESSONS.filter((l) => (state.lessonProgress?.[l.id]?.completed || 0) > 0).length;
  const dueCount = getDueLessons(state, LESSONS).length;
  const level = Math.floor((state.xp || 0) / 150) + 1;

  $('home-lessons-done').textContent = `${completedCount} / ${LESSONS.length}`;
  $('home-due-count').textContent = dueCount;
  $('home-level-label').textContent = `Level ${level}`;

  // Word of the day
  const wotd = getWordOfTheDay();
  $('wotd-word').textContent = wotd.word;
  $('wotd-ipa').textContent = wotd.ipa;
  $('wotd-pos').textContent = wotd.pos;
  $('wotd-en').textContent = wotd.en;
  $('wotd-native').textContent = lang.id === 'en' ? '' : (wotd[lang.id] || '');
  $('wotd-example').textContent = wotd.example;

  // Language grid
  const grid = $('home-lang-grid');
  grid.innerHTML = NATIVE_LANGUAGES.map(
    (l) => `
      <button type="button" class="lang-btn ${l.id === lang.id ? 'is-active' : ''}" data-lang="${l.id}">
        <strong>${escapeHtml(l.native)}</strong>
        <span>${escapeHtml(l.name)}</span>
      </button>
    `
  ).join('');
  grid.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => setNativeLanguage(btn.dataset.lang));
  });
}

/* ==================== PATH & LESSON PLAYER ==================== */
function renderPathMap() {
  $('path-map').hidden = false;
  $('lesson-player').hidden = true;

  const dueLessons = getDueLessons(state, LESSONS);
  const dueBadge = $('path-due-badge');
  dueBadge.hidden = dueLessons.length === 0;
  dueBadge.textContent = `${dueLessons.length} due for review`;

  let lastUnit = 0;
  const html = [];
  LESSONS.forEach((lesson, idx) => {
    if (lesson.unit !== lastUnit) {
      lastUnit = lesson.unit;
      const unitNames = {
        1: 'Unit 1 · Everyday Foundations',
        2: 'Unit 2 · Workplace Confidence',
        3: 'Unit 3 · Interviews & Opinions',
      };
      html.push(`<div class="path-unit-label">${unitNames[lesson.unit] || `Unit ${lesson.unit}`}</div>`);
    }
    const prog = state.lessonProgress?.[lesson.id];
    const isDone = (prog?.completed || 0) > 0;
    const inProgress = Boolean(prog?.inProgress);
    const resumeStep = getLessonResumeStep(prog);
    const stepStates = getLessonStepStates(prog);
    const isDue = dueLessons.some((d) => d.id === lesson.id);
    const btnLabel = inProgress
      ? `Continue · ${LESSON_STEP_NAMES[resumeStep]}`
      : isDue
        ? 'Review now'
        : isDone
          ? 'Practice again'
          : 'Start lesson';

    const stepChips = LESSON_STEP_NAMES.map((name, i) => {
      const done = stepStates[i];
      const current = inProgress && i === resumeStep;
      const aria = `Step ${i + 1}: ${name}${done ? ' (completed)' : ''}${current ? ' (current)' : ''}`;
      return `<button type="button" class="lesson-step-chip ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}" data-step-lesson="${lesson.id}" data-step="${i}" aria-label="${aria}">${done ? '✓' : `${i + 1}.`} ${name}</button>`;
    }).join('');

    html.push(`
      <article class="lesson-card ${isDone ? 'is-done' : ''} ${isDue ? 'is-due' : ''} ${inProgress ? 'is-in-progress' : ''}">
        <div class="lesson-left">
          <div class="lesson-node">${isDone ? '✓' : idx + 1}</div>
          <div class="lesson-info">
            <h3>${escapeHtml(lesson.title)}</h3>
            <div class="lesson-meta-row">
              <span class="pattern-chip">${escapeHtml(lesson.patternTag)}</span>
              <span>${escapeHtml(lesson.level)}</span>
              <span>${escapeHtml(lesson.duration)}</span>
              <span>+${lesson.xp} XP</span>
              ${isDone ? `<span>Best ${prog.bestScore}%</span>` : ''}
              ${isDue ? `<span class="due-tag">Due review</span>` : ''}
            </div>
            <div class="lesson-step-chips" role="group" aria-label="Jump to a step for ${escapeHtml(lesson.title)}">
              ${stepChips}
            </div>
          </div>
        </div>
        <button type="button" class="btn ${isDue || !isDone ? 'btn-lilac' : 'btn-glass'} btn-compact" data-start-lesson="${lesson.id}">
          ${btnLabel}
        </button>
      </article>
    `);
  });

  $('path-map').innerHTML = html.join('');
  $('path-map').querySelectorAll('[data-start-lesson]').forEach((btn) => {
    btn.addEventListener('click', () => startLesson(btn.dataset.startLesson));
  });
  $('path-map').querySelectorAll('[data-step-lesson]').forEach((btn) => {
    btn.addEventListener('click', () => startLesson(btn.dataset.stepLesson, Number(btn.dataset.step)));
  });
}

function startLesson(lessonId, startStep = null) {
  const lesson = LESSONS.find((l) => l.id === lessonId);
  if (!lesson) return;
  activeLesson = lesson;
  const prog = startOrResumeLesson(state, lesson.id, startStep);
  lessonStep = Math.max(0, Math.min(3, Number(prog.currentStep) || 0));
  jumbleIndex = Math.max(0, Math.min(Math.max(0, lesson.jumbles.length - 1), Number(prog.jumbleIndex) || 0));
  speakIndex = Math.max(
    0,
    Math.min(Math.max(0, lesson.speakPrompts.length - 1), Number(prog.speakIndex) || 0)
  );
  lessonScores = Array.isArray(prog.scores) ? [...prog.scores] : [];
  jumblePicked = [];
  stopAllRecognizers();
  $('path-map').hidden = true;
  $('lesson-player').hidden = false;
  $('lesson-xp-tag').textContent = `+${activeLesson.xp} XP`;
  prepareJumble();
  renderLessonStep();
}

function prepareJumble() {
  const j = activeLesson?.jumbles?.[jumbleIndex];
  if (!j) return;
  const words = j.answer.split(/\s+/).concat(j.distractors || []);
  jumbleShuffled = words
    .map((word) => ({ word, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map((x) => x.word);
  jumblePicked = [];
}

function saveActiveCheckpoint(patch = {}) {
  if (!activeLesson) return;
  saveLessonCheckpoint(state, activeLesson.id, {
    currentStep: lessonStep,
    jumbleIndex,
    speakIndex,
    scores: lessonScores.slice(-50),
    inProgress: lessonStep < 4,
    ...patch,
  });
}

function completeActiveStep(stepIndex, patch = {}) {
  if (!activeLesson) return;
  markLessonStepDone(state, activeLesson.id, stepIndex, {
    currentStep: lessonStep,
    jumbleIndex,
    speakIndex,
    scores: lessonScores.slice(-50),
    inProgress: lessonStep < 4,
    ...patch,
  });
}

function updateStepper() {
  const prog = activeLesson ? state.lessonProgress?.[activeLesson.id] : null;
  const doneSteps = getLessonStepStates(prog);
  document.querySelectorAll('#lesson-stepper .step-dot').forEach((el) => {
    const s = Number(el.dataset.step);
    const isActive = s === lessonStep;
    el.classList.toggle('is-active', isActive);
    el.classList.toggle('is-complete', !isActive && doneSteps[s]);
    if (isActive) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
}

function jumpToLessonStep(targetStep) {
  if (!activeLesson) return;
  const step = Math.max(0, Math.min(3, Number(targetStep) || 0));
  if (step === lessonStep) return;
  stopAllRecognizers();
  const prog = state.lessonProgress?.[activeLesson.id];
  const doneSteps = getLessonStepStates(prog);
  if (step === 1) {
    if (doneSteps[1]) jumbleIndex = 0;
    prepareJumble();
  }
  if (step === 2 && doneSteps[2]) {
    speakIndex = 0;
  }
  lessonStep = step;
  saveActiveCheckpoint();
  renderLessonStep();
}

function renderLessonStep() {
  if (!activeLesson) return;
  updateStepper();
  const body = $('lesson-body');
  const lang = nativeLang();

  // STEP 0: Grammar Pattern Rule
  if (lessonStep === 0) {
    const ruleText = activeLesson.rule[lang] || activeLesson.rule.en;
    body.innerHTML = `
      <span class="meta-category">Step 1 · Pattern Rule</span>
      <h2 style="margin:6px 0 8px">${escapeHtml(activeLesson.title)}</h2>
      <div class="formula-row">
        ${activeLesson.formula.map((f) => `<span class="formula-block">${escapeHtml(f)}</span>`).join('<span class="muted">+</span>')}
      </div>
      <div class="rule-native-box">
        <strong>${escapeHtml(getNativeLangMeta(lang).name)} tip:</strong>
        <p style="margin:6px 0 0">${escapeHtml(ruleText)}</p>
        ${lang !== 'en' ? `<p class="muted" style="margin:6px 0 0;font-size:0.86rem">${escapeHtml(activeLesson.rule.en)}</p>` : ''}
      </div>
      <h3 style="font-size:0.95rem;margin:14px 0 10px">Real-life examples</h3>
      ${activeLesson.examples
        .map(
          (ex, i) => `
          <div class="example-card">
            <div>
              <strong>${escapeHtml(ex.en)}</strong>
              ${lang !== 'en' ? `<span>${escapeHtml(ex[lang] || '')}</span>` : ''}
            </div>
            <button type="button" class="icon-chip-btn" data-play-ex="${i}">Listen</button>
          </div>`
        )
        .join('')}
      <div class="lesson-nav-row">
        <span></span>
        <button type="button" class="btn btn-lilac" id="btn-step-next">Practice Word Jumble →</button>
      </div>
    `;
    body.querySelectorAll('[data-play-ex]').forEach((b) => {
      b.addEventListener('click', () => speak(activeLesson.examples[Number(b.dataset.playEx)].en));
    });
    $('btn-step-next').addEventListener('click', () => {
      lessonStep = 1;
      jumbleIndex = 0;
      jumblePicked = [];
      prepareJumble();
      completeActiveStep(0, { currentStep: 1, jumbleIndex: 0 });
      renderLessonStep();
    });
    return;
  }

  // STEP 1: Word Jumble Builder
  if (lessonStep === 1) {
    const j = activeLesson.jumbles[jumbleIndex];
    const promptText = j.prompt[lang] || j.prompt.en;
    body.innerHTML = `
      <span class="meta-category">Step 2 · Sentence Builder (${jumbleIndex + 1} / ${activeLesson.jumbles.length})</span>
      <h2 style="margin:6px 0 12px">Tap the words to translate into English</h2>
      <div class="jumble-prompt-box">
        <span class="muted" style="font-size:0.78rem">TRANSLATE FROM ${escapeHtml(getNativeLangMeta(lang).name.toUpperCase())}</span>
        <p class="prompt-native">${escapeHtml(promptText)}</p>
      </div>
      <div class="jumble-dropzone" id="jumble-dropzone">
        ${
          jumblePicked.length
            ? jumblePicked
                .map(
                  (idx, pos) =>
                    `<button type="button" class="word-tile in-answer" data-unpick="${pos}">${escapeHtml(jumbleShuffled[idx])}</button>`
                )
                .join('')
            : '<span class="muted" style="font-size:0.86rem">Tap word tiles below to build the sentence...</span>'
        }
      </div>
      <div class="jumble-bank">
        ${jumbleShuffled
          .map(
            (w, idx) =>
              `<button type="button" class="word-tile ${jumblePicked.includes(idx) ? 'is-used' : ''}" data-pick="${idx}">${escapeHtml(w)}</button>`
          )
          .join('')}
      </div>
      <div id="jumble-fb"></div>
      <div class="lesson-nav-row">
        <button type="button" class="btn btn-glass" id="btn-jumble-clear">Clear</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-lilac" id="btn-jumble-check">Check sentence</button>
          <button type="button" class="btn btn-glass" id="btn-jumble-next" hidden>Next →</button>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.pick);
        if (!jumblePicked.includes(idx)) {
          jumblePicked.push(idx);
          renderLessonStep();
        }
      });
    });
    body.querySelectorAll('[data-unpick]').forEach((b) => {
      b.addEventListener('click', () => {
        jumblePicked.splice(Number(b.dataset.unpick), 1);
        renderLessonStep();
      });
    });
    $('btn-jumble-clear').addEventListener('click', () => {
      jumblePicked = [];
      renderLessonStep();
    });
    $('btn-jumble-check').addEventListener('click', () => {
      const built = jumblePicked.map((i) => jumbleShuffled[i]).join(' ').trim();
      const target = j.answer.trim();
      const norm = (s) => s.toLowerCase().replace(/[.,!?’‘']/g, '').replace(/\s+/g, ' ').trim();
      const ok = norm(built) === norm(target);
      lessonScores.push(ok ? 100 : 60);
      saveActiveCheckpoint();
      speak(target);
      $('jumble-fb').innerHTML = ok
        ? `<div class="inline-feedback is-good"><strong>Perfect!</strong> "${escapeHtml(target)}"<br><span style="font-size:0.84rem">${escapeHtml(j.note)}</span></div>`
        : `<div class="inline-feedback is-warn"><strong>Almost!</strong> Correct order: <strong>"${escapeHtml(target)}"</strong><br><span style="font-size:0.84rem">${escapeHtml(j.note)}</span></div>`;
      $('btn-jumble-next').hidden = false;
      $('btn-jumble-check').hidden = true;
    });
    $('btn-jumble-next').addEventListener('click', () => {
      if (jumbleIndex < activeLesson.jumbles.length - 1) {
        jumbleIndex += 1;
        prepareJumble();
        saveActiveCheckpoint({ currentStep: 1 });
        renderLessonStep();
      } else {
        lessonStep = 2;
        speakIndex = 0;
        completeActiveStep(1, { currentStep: 2, speakIndex: 0 });
        renderLessonStep();
      }
    });
    return;
  }

  // STEP 2: Translate & Speak
  if (lessonStep === 2) {
    const sp = activeLesson.speakPrompts[speakIndex];
    const promptText = sp.prompt[lang] || sp.prompt.en;
    body.innerHTML = `
      <span class="meta-category">Step 3 · Translate & Speak (${speakIndex + 1} / ${activeLesson.speakPrompts.length})</span>
      <h2 style="margin:6px 0 12px">Say the sentence aloud in English</h2>
      <div class="jumble-prompt-box">
        <p class="prompt-native">${escapeHtml(promptText)}</p>
        <button type="button" class="text-link-btn" id="btn-sp-peek" style="margin-top:8px">Show English hint</button>
        <p id="sp-hint-text" class="muted" hidden style="margin:6px 0 0">${escapeHtml(sp.target)}</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn btn-speak" id="btn-sp-rec">Speak aloud</button>
        <button type="button" class="btn btn-glass" id="btn-sp-listen">Hear model</button>
      </div>
      <textarea id="sp-typed" rows="2" placeholder="Or type what you would say here..."></textarea>
      <div id="sp-fb"></div>
      <div class="lesson-nav-row">
        <button type="button" class="btn btn-glass" id="btn-sp-check">Check answer</button>
        <button type="button" class="btn btn-lilac" id="btn-sp-next">
          ${speakIndex < activeLesson.speakPrompts.length - 1 ? 'Next sentence →' : 'Free Speaking →'}
        </button>
      </div>
    `;

    $('btn-sp-peek').addEventListener('click', () => {
      $('sp-hint-text').hidden = !$('sp-hint-text').hidden;
    });
    $('btn-sp-listen').addEventListener('click', () => speak(sp.target));

    const checkSpeak = (transcript, dur = 0) => {
      const res = evaluateAttempt(sp.target, transcript, dur);
      lessonScores.push(res.score);
      saveActiveCheckpoint();
      $('sp-fb').innerHTML = `
        <div class="inline-feedback ${res.score >= 70 ? 'is-good' : 'is-warn'}">
          <strong>${res.score}% match</strong> — ${escapeHtml(res.feedback)}
        </div>
        <div class="aligned-tokens">
          ${res.tokens.map((t) => `<span class="tok tok-${t.status}">${escapeHtml(t.word)}</span>`).join('')}
        </div>
      `;
    };

    $('btn-sp-check').addEventListener('click', () => {
      const val = $('sp-typed').value.trim();
      if (!val) return toast('Speak or type your sentence first.');
      checkSpeak(val);
    });

    $('btn-sp-rec').addEventListener('click', () => {
      if (lessonRec) {
        lessonRec.stop();
        return;
      }
      if (!isRecognitionSupported()) {
        return toast('Mic recognition not supported in this browser — type below instead.');
      }
      const btn = $('btn-sp-rec');
      btn.classList.add('is-recording');
      btn.textContent = 'Stop listening';
      lessonRecStart = Date.now();
      lessonRec = createRecognizer({
        onInterim: (t) => {
          $('sp-typed').value = t;
        },
        onError: (m) => toast(m),
        onEnd: (finalT) => {
          btn.classList.remove('is-recording');
          btn.textContent = 'Speak aloud';
          const dur = (Date.now() - lessonRecStart) / 1000;
          lessonRec = null;
          if (finalT) checkSpeak(finalT, dur);
        },
      });
      lessonRec.start();
    });

    $('btn-sp-next').addEventListener('click', () => {
      stopAllRecognizers();
      if (speakIndex < activeLesson.speakPrompts.length - 1) {
        speakIndex += 1;
        saveActiveCheckpoint({ currentStep: 2 });
        renderLessonStep();
      } else {
        lessonStep = 3;
        completeActiveStep(2, { currentStep: 3 });
        renderLessonStep();
      }
    });
    return;
  }

  // STEP 3: Free Speaking
  if (lessonStep === 3) {
    const fs = activeLesson.freeSpeak;
    body.innerHTML = `
      <span class="meta-category">Step 4 · Free Speaking</span>
      <h2 style="margin:6px 0 8px">Speak in your own words</h2>
      <div class="jumble-prompt-box">
        <p style="margin:0;font-size:1.05rem;font-weight:700">${escapeHtml(fs.prompt)}</p>
        <p class="muted" style="margin:6px 0 0;font-size:0.86rem">${escapeHtml(fs.hint)}</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn btn-speak" id="btn-fs-rec">Speak freely</button>
        <button type="button" class="btn btn-glass" id="btn-fs-sample">Hear sample</button>
      </div>
      <textarea id="fs-typed" rows="3" placeholder="Speak into your mic or write 1–2 sentences here..."></textarea>
      <div id="fs-fb"></div>
      <div class="lesson-nav-row">
        <button type="button" class="btn btn-glass" id="btn-fs-check">Get Nova Feedback</button>
        <button type="button" class="btn btn-lilac" id="btn-fs-finish">Complete Lesson (+${activeLesson.xp} XP)</button>
      </div>
    `;

    $('btn-fs-sample').addEventListener('click', () => {
      speak(fs.sample);
      $('fs-fb').innerHTML = `<div class="inline-feedback is-good"><strong>Sample answer:</strong> ${escapeHtml(fs.sample)}</div>`;
    });

    $('btn-fs-check').addEventListener('click', async () => {
      const val = $('fs-typed').value.trim();
      if (!val) return toast('Say or write a sentence first.');
      const kwRes = evaluateRoleplayTurn(val, fs.keywords);
      lessonScores.push(kwRes.score);
      saveActiveCheckpoint();
      $('fs-fb').innerHTML = `<div class="inline-feedback is-good"><strong>Checking with Nova...</strong></div>`;
      const reply = await askNovaTutor({
        message: val,
        nativeLang: nativeLang(),
        aiConfig: state.aiConfig,
      });
      $('fs-fb').innerHTML = `
        <div class="inline-feedback is-good">
          <strong>Clarity score: ${kwRes.score}%</strong> · ${escapeHtml(kwRes.feedback)}
          ${reply.corrected ? `<div class="bubble-corrected">Natural version: "${escapeHtml(reply.corrected)}"</div>` : ''}
          ${reply.explanation ? `<div class="bubble-native">${escapeHtml(reply.explanation)}</div>` : ''}
        </div>
      `;
    });

    $('btn-fs-rec').addEventListener('click', () => {
      if (lessonRec) {
        lessonRec.stop();
        return;
      }
      if (!isRecognitionSupported()) return toast('Mic not supported — type your response instead.');
      const btn = $('btn-fs-rec');
      btn.classList.add('is-recording');
      btn.textContent = 'Stop';
      lessonRec = createRecognizer({
        onInterim: (t) => ($('fs-typed').value = t),
        onError: (m) => toast(m),
        onEnd: () => {
          btn.classList.remove('is-recording');
          btn.textContent = 'Speak freely';
          lessonRec = null;
        },
      });
      lessonRec.start();
    });

    $('btn-fs-finish').addEventListener('click', () => {
      stopAllRecognizers();
      const avg = lessonScores.length
        ? Math.round(lessonScores.reduce((a, b) => a + b, 0) / lessonScores.length)
        : 85;
      const { nextStage, daysUntilReview } = recordLessonComplete(state, {
        lessonId: activeLesson.id,
        title: activeLesson.title,
        score: avg,
        xp: activeLesson.xp,
      });
      renderHeaderMeta();
      lessonStep = 4;
      updateStepper();
      body.innerHTML = `
        <div class="rp-complete">
          <div class="rp-complete-score">+${activeLesson.xp} XP</div>
          <h3>Lesson Complete!</h3>
          <p class="muted">Average score: <strong>${avg}%</strong> · Spaced review scheduled in <strong>${daysUntilReview} day${daysUntilReview > 1 ? 's' : ''}</strong> (Stage ${nextStage + 1}/${SR_INTERVALS_DAYS.length}).</p>
          <div class="rp-complete-actions">
            <button type="button" class="btn btn-lilac" id="btn-lesson-back">Back to Fluency Path</button>
          </div>
        </div>
      `;
      $('btn-lesson-back').addEventListener('click', () => {
        activeLesson = null;
        renderPathMap();
      });
    });
  }
}

/* ==================== ASK NOVA AI TUTOR ==================== */
function renderAiModeBadge() {
  const mode = state.aiConfig?.mode || 'auto';
  const dot = $('ai-mode-dot');
  const label = $('ai-mode-label');
  if (mode === 'custom' && state.aiConfig.apiKey) {
    dot.style.background = '#34d399';
    label.textContent = 'Live API';
  } else if (mode === 'builtin') {
    dot.style.background = '#ffd84d';
    label.textContent = 'Offline Coach';
  } else {
    dot.style.background = '#9b7bff';
    label.textContent = 'AI Settings';
  }
}

function appendTutorBubble({ role, text, corrected, explanation, tip, source }) {
  const feed = $('tutor-feed');
  const row = document.createElement('div');
  row.className = `bubble-row ${role === 'user' ? 'is-user' : 'is-partner'}`;

  let inner = escapeHtml(text);
  if (corrected) {
    inner += `<div class="bubble-corrected">✨ ${escapeHtml(corrected)}</div>`;
  }
  if (explanation) {
    inner += `<div class="bubble-native">${escapeHtml(explanation)}</div>`;
  }
  if (tip) {
    inner += `<div class="bubble-tip">💡 ${escapeHtml(tip)}</div>`;
  }

  const audioBtn =
    role === 'assistant'
      ? `<button type="button" class="text-link-btn" data-say-btn>Listen</button>`
      : '';
  const srcTag =
    source === 'live-worker'
      ? 'Live AI'
      : source === 'live-custom'
        ? 'Live API'
        : source === 'coach'
          ? 'Smart Coach'
          : '';

  row.innerHTML = `
    <div class="bubble">${inner}</div>
    <div class="bubble-meta">${role === 'user' ? 'You' : 'Nova'} ${srcTag ? `· ${srcTag}` : ''} ${audioBtn}</div>
  `;
  const sayBtn = row.querySelector('[data-say-btn]');
  if (sayBtn) {
    sayBtn.addEventListener('click', () => speak(corrected || text));
  }
  feed.appendChild(row);
  feed.scrollTop = feed.scrollHeight;
}

async function sendTutorMessage(overrideText) {
  const input = $('tutor-input');
  const text = (overrideText ?? input.value).trim();
  if (!text) return;
  input.value = '';

  appendTutorBubble({ role: 'user', text });
  tutorHistory.push({ role: 'user', content: text });

  const reply = await askNovaTutor({
    message: text,
    nativeLang: nativeLang(),
    history: tutorHistory,
    aiConfig: state.aiConfig,
  });

  tutorHistory.push({ role: 'assistant', content: reply.reply });
  appendTutorBubble({ role: 'assistant', text: reply.reply, ...reply });
}

function initTutorWelcome() {
  if ($('tutor-feed').children.length > 0) return;
  const lang = getNativeLangMeta(nativeLang());
  appendTutorBubble({
    role: 'assistant',
    text: "Hi! I'm Nova, your friendly English tutor. Type or speak any sentence — I'll gently fix mistakes and explain why.",
    explanation: lang.greeting,
    tip: 'Tap one of the quick chips above to test me!',
    source: 'coach',
  });
}

/* ==================== ROLEPLAY ==================== */
function renderRoleplayPicker() {
  const picker = $('roleplay-picker');
  picker.innerHTML = ROLEPLAYS.map(
    (rp) => `
      <button type="button" class="rp-card ${rp.id === activeRpId ? 'is-active' : ''}" data-rp="${rp.id}">
        <span class="meta-category">${escapeHtml(rp.category)}</span>
        <strong>${escapeHtml(rp.title)}</strong>
        <span>${escapeHtml(rp.partnerName)} · ${escapeHtml(rp.level)}</span>
      </button>
    `
  ).join('');
  picker.querySelectorAll('.rp-card').forEach((b) => {
    b.addEventListener('click', () => {
      activeRpId = b.dataset.rp;
      startRoleplay();
      renderRoleplayPicker();
    });
  });
}

function getActiveRoleplay() {
  return ROLEPLAYS.find((r) => r.id === activeRpId) || ROLEPLAYS[0];
}

function startRoleplay() {
  const rp = getActiveRoleplay();
  rpTurnIndex = 0;
  rpTurnScores = [];
  rpHistory = [];
  $('roleplay-stage')?.classList.remove('is-complete');
  $('rp-category').textContent = rp.category;
  $('rp-title').textContent = rp.title;
  $('rp-partner').textContent = `With ${rp.partnerName} · ${rp.partnerRole}`;
  $('rp-composer').hidden = false;
  $('rp-complete').hidden = true;
  $('rp-hint-text').hidden = true;
  $('rp-sample-text').hidden = true;
  $('rp-feed').innerHTML = '';
  pushRoleplayPartnerTurn();
}

function pushRoleplayPartnerTurn() {
  const rp = getActiveRoleplay();
  const turn = rp.turns[rpTurnIndex];
  if (!turn) return;
  $('rp-turn-badge').textContent = `Turn ${rpTurnIndex + 1} of ${rp.turns.length}`;
  $('rp-hint-text').textContent = `Starter: ${turn.hint}`;
  $('rp-sample-text').textContent = `Sample: "${turn.sample}"`;
  $('rp-hint-text').hidden = true;
  $('rp-sample-text').hidden = true;

  const feed = $('rp-feed');
  const row = document.createElement('div');
  row.className = 'bubble-row is-partner';
  row.innerHTML = `
    <div class="bubble">${escapeHtml(turn.partner)}</div>
    <div class="bubble-meta">${escapeHtml(rp.partnerName)} · <button type="button" class="text-link-btn" data-rp-say>Listen</button></div>
  `;
  row.querySelector('[data-rp-say]').addEventListener('click', () => speak(turn.partner));
  feed.appendChild(row);
  feed.scrollTop = feed.scrollHeight;
}

function sendRoleplayReply() {
  const input = $('rp-input');
  const text = input.value.trim();
  if (!text) return toast('Speak or type your reply first.');
  input.value = '';

  const rp = getActiveRoleplay();
  const turn = rp.turns[rpTurnIndex];
  const res = evaluateRoleplayTurn(text, turn.keywords);
  rpTurnScores.push(res.score);
  rpHistory.push({ text, score: res.score });

  const feed = $('rp-feed');
  const row = document.createElement('div');
  row.className = 'bubble-row is-user';
  row.innerHTML = `
    <div class="bubble">${escapeHtml(text)}</div>
    <div class="bubble-feedback">${res.score}% · ${escapeHtml(res.feedback)}</div>
  `;
  feed.appendChild(row);
  feed.scrollTop = feed.scrollHeight;

  if (rpTurnIndex < rp.turns.length - 1) {
    rpTurnIndex += 1;
    setTimeout(pushRoleplayPartnerTurn, 420);
  } else {
    const finalScore = Math.round(rpTurnScores.reduce((a, b) => a + b, 0) / rpTurnScores.length);
    recordRoleplayComplete(state, { roleplayId: rp.id, title: rp.title, score: finalScore });
    renderHeaderMeta();
    $('rp-composer').hidden = true;
    $('rp-complete').hidden = false;
    $('roleplay-stage')?.classList.add('is-complete');
    $('rp-final-score').textContent = `${finalScore}%`;
    $('rp-final-copy').textContent = `You finished "${rp.title}" and earned +40 XP.`;
  }
}

/* ==================== STUDIO & LIBRARY ==================== */
function filteredPhrases() {
  return studioCategory === 'all' ? PHRASES : PHRASES.filter((p) => p.category === studioCategory);
}

function renderStudioFilters() {
  $('studio-filters').innerHTML = SCENARIO_CATEGORIES.map(
    (c) => `<button type="button" class="filter-chip ${c.id === studioCategory ? 'is-active' : ''}" data-sc="${c.id}">${escapeHtml(c.label)}</button>`
  ).join('');
  $('studio-filters').querySelectorAll('[data-sc]').forEach((b) => {
    b.addEventListener('click', () => {
      studioCategory = b.dataset.sc;
      studioIndex = 0;
      renderStudioFilters();
      renderStudioPhrase();
    });
  });
}

function renderStudioPhrase() {
  const list = filteredPhrases();
  if (!list.length) return;
  studioIndex = ((studioIndex % list.length) + list.length) % list.length;
  const p = list[studioIndex];
  const stat = state.phraseStats[p.id];

  $('phrase-category').textContent = p.category;
  $('phrase-level').textContent = p.level;
  $('phrase-best').hidden = !stat;
  if (stat) $('phrase-best').textContent = `Best ${stat.bestScore}%`;
  $('phrase-index').textContent = `${studioIndex + 1} / ${list.length}`;
  $('studio-progress-fill').style.width = `${Math.round(((studioIndex + 1) / list.length) * 100)}%`;
  $('phrase-title').textContent = p.title;
  $('phrase-text').textContent = p.text;
  $('phrase-ipa').textContent = p.ipa;
  $('phrase-stress').textContent = p.stress;
  $('phrase-tip').textContent = p.tip;
  $('phrase-guides').hidden = !state.prefs.showIpa;
  $('studio-feedback').hidden = true;
}

function showStudioFeedback(phrase, transcript, durationSeconds = 0) {
  const res = evaluateAttempt(phrase.text, transcript, durationSeconds, phrase.targetWpm);
  recordPractice(state, {
    phraseId: phrase.id,
    title: phrase.title,
    score: res.score,
    wpm: res.wpm,
    durationSeconds: durationSeconds || 25,
  });
  renderHeaderMeta();

  $('studio-feedback').hidden = false;
  $('fb-score').textContent = `${res.score}%`;
  $('fb-wpm').textContent = res.wpm ? `${res.wpm}` : '—';
  $('fb-pace').textContent = res.wpm ? `${res.paceLabel} (wpm)` : 'Pace';
  $('fb-coaching').textContent = res.feedback;
  $('fb-transcript').textContent = transcript;
  $('fb-tokens').innerHTML = res.tokens
    .map((t) => `<span class="tok tok-${t.status}">${escapeHtml(t.word)}</span>`)
    .join('');
}

function renderLibrary() {
  const cats = [{ id: 'all', label: 'All' }, ...SCENARIO_CATEGORIES.slice(1)];
  $('library-filters').innerHTML = cats
    .map(
      (c) => `<button type="button" class="filter-chip ${c.id === libraryCategory ? 'is-active' : ''}" data-lc="${c.id}">${escapeHtml(c.label)}</button>`
    )
    .join('');
  $('library-filters').querySelectorAll('[data-lc]').forEach((b) => {
    b.addEventListener('click', () => {
      libraryCategory = b.dataset.lc;
      renderLibrary();
    });
  });

  const q = librarySearch.trim().toLowerCase();
  const items = PHRASEBOOK.filter((item) => {
    if (libraryCategory !== 'all' && item.category !== libraryCategory) return false;
    if (!q) return true;
    return `${item.basic} ${item.natural} ${item.note}`.toLowerCase().includes(q);
  });

  $('library-list').innerHTML = items
    .map(
      (it) => `
      <article class="lib-card">
        <span class="meta-category">${escapeHtml(it.category)}</span>
        <span class="lib-avoid">"${escapeHtml(it.basic)}"</span>
        <span class="lib-better">"${escapeHtml(it.natural)}"</span>
        <p class="lib-why">${escapeHtml(it.note)}</p>
        <div>
          <button type="button" class="icon-chip-btn" data-pb-say="${escapeHtml(it.natural)}">Listen</button>
        </div>
      </article>`
    )
    .join('');
  $('library-list').querySelectorAll('[data-pb-say]').forEach((b) => {
    b.addEventListener('click', () => speak(b.dataset.pbSay));
  });
}

/* ==================== PROGRESS ==================== */
function renderProgress() {
  const goal = state.dailyGoalMinutes || 10;
  const mins = state.todayMinutes || 0;
  const pct = Math.min(1, mins / goal);
  const circ = 2 * Math.PI * 50;
  $('goal-ring-circle').style.strokeDashoffset = `${circ * (1 - pct)}`;
  $('ring-mins').textContent = mins;
  $('ring-target').textContent = goal;
  $('daily-goal-select').value = String(goal);

  $('stat-xp').textContent = `${state.xp || 0} XP`;
  $('stat-streak').textContent = `${state.streak || 0} days`;

  const scores = Object.values(state.phraseStats).map((s) => s.bestScore);
  const avg = scores.length ? `${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}%` : '—';
  const mastered = scores.filter((s) => s >= 80).length;
  $('stat-avg').textContent = avg;
  $('stat-mastered').textContent = `${mastered} / ${PHRASES.length}`;

  // Spaced repetition list
  const srEl = $('sr-list');
  const due = getDueLessons(state, LESSONS);
  srEl.innerHTML = LESSONS.map((l) => {
    const prog = state.lessonProgress?.[l.id];
    const isDue = due.some((d) => d.id === l.id);
    const inProgress = Boolean(prog?.inProgress);
    const resumeStep = getLessonResumeStep(prog);
    const label = inProgress
      ? `In progress · ${resumeStep + 1}. ${LESSON_STEP_NAMES[resumeStep]}`
      : !prog || !(prog.completed > 0)
        ? 'Start'
        : isDue
          ? 'Due today'
          : `Next: ${prog.nextReviewDate || '—'}`;
    return `<div class="sr-row">
      <span>${escapeHtml(l.title)}</span>
      <button type="button" class="text-link-btn" data-review-lesson="${l.id}">${escapeHtml(label)} →</button>
    </div>`;
  }).join('');
  srEl.querySelectorAll('[data-review-lesson]').forEach((b) => {
    b.addEventListener('click', () => {
      setView('path');
      startLesson(b.dataset.reviewLesson);
    });
  });

  // Mastery by category
  const catStats = SCENARIO_CATEGORIES.slice(1).map((c) => {
    const subset = PHRASES.filter((p) => p.category === c.id);
    const done = subset.filter((p) => (state.phraseStats[p.id]?.bestScore || 0) >= 80).length;
    return `<div class="mastery-row"><span>${escapeHtml(c.label)}</span><strong>${done} / ${subset.length}</strong></div>`;
  });
  $('mastery-list').innerHTML = catStats.join('');

  // Recent
  const rec = state.recentSessions || [];
  $('recent-list').innerHTML = rec.length
    ? rec
        .slice(0, 8)
        .map(
          (r) =>
            `<div class="recent-row"><span>${escapeHtml(r.title)} <span class="muted">(${escapeHtml(r.type)})</span></span><strong>${r.score}%</strong></div>`
        )
        .join('')
    : '<p class="muted" style="font-size:0.88rem">No sessions yet. Start a lesson from Home or Path!</p>';
}

/* ==================== VOICE LIST ==================== */
function populateVoices() {
  const sel = $('voice-select');
  if (!sel) return;
  const current = getEdgeVoiceId(state.prefs.voiceName);
  sel.innerHTML = EDGE_VOICES.map(
    (voice) => `<option value="${escapeHtml(voice.id)}">${escapeHtml(voice.label)}</option>`
  ).join('');
  sel.value = current;
  if (state.prefs.voiceName !== current) {
    state.prefs.voiceName = current;
    saveProgress(state);
  }
}

/* ==================== BOOTSTRAP ==================== */
function pickContinueLesson() {
  const due = getDueLessons(state, LESSONS);
  const dueInProgress = due.find((l) => state.lessonProgress?.[l.id]?.inProgress);
  if (dueInProgress) return dueInProgress;
  if (due.length) return due[0];
  const inProgress = LESSONS.find((l) => state.lessonProgress?.[l.id]?.inProgress);
  if (inProgress) return inProgress;
  return LESSONS.find((l) => !(state.lessonProgress?.[l.id]?.completed > 0)) || LESSONS[0];
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.jump));
  });
  document.querySelectorAll('[data-open-step]').forEach((el) => {
    const handler = () => {
      const stepNum = Number(el.dataset.openStep || 0);
      const next = pickContinueLesson();
      setView('path');
      startLesson(next.id, stepNum);
    };
    el.addEventListener('click', handler);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handler();
      }
    });
  });
  $('brand-home').addEventListener('click', (e) => {
    e.preventDefault();
    setView('home');
  });

  // Language switcher
  $('native-lang-select').addEventListener('change', (e) => setNativeLanguage(e.target.value));

  // Home CTAs
  $('btn-home-continue').addEventListener('click', () => {
    const next = pickContinueLesson();
    setView('path');
    startLesson(next.id);
  });
  $('btn-home-ask').addEventListener('click', () => setView('tutor'));
  $('btn-wotd-listen').addEventListener('click', () => {
    const w = getWordOfTheDay();
    speak(`${w.word}. ${w.example}`);
  });

  // Path exit
  $('btn-lesson-exit').addEventListener('click', () => {
    stopAllRecognizers();
    activeLesson = null;
    renderPathMap();
  });

  // Lesson stepper: jump directly to any step
  document.querySelectorAll('#lesson-stepper .step-dot').forEach((el) => {
    el.addEventListener('click', () => jumpToLessonStep(Number(el.dataset.step)));
  });

  // Tutor
  $('btn-toggle-ai-settings').addEventListener('click', () => {
    const panel = $('ai-settings-panel');
    panel.hidden = !panel.hidden;
    $('ai-mode-select').value = state.aiConfig.mode || 'auto';
    $('ai-endpoint-input').value = state.aiConfig.endpoint || '';
    $('ai-model-input').value = state.aiConfig.model || 'gpt-4o-mini';
    $('ai-key-input').value = state.aiConfig.apiKey || '';
  });
  $('btn-save-ai-settings').addEventListener('click', () => {
    state.aiConfig = {
      mode: $('ai-mode-select').value,
      endpoint: $('ai-endpoint-input').value.trim() || 'https://api.openai.com/v1/chat/completions',
      model: $('ai-model-input').value.trim() || 'gpt-4o-mini',
      apiKey: $('ai-key-input').value.trim(),
    };
    saveProgress(state);
    renderAiModeBadge();
    $('ai-settings-panel').hidden = true;
    toast('AI tutor settings saved locally');
  });
  $('btn-clear-ai-key').addEventListener('click', () => {
    state.aiConfig.apiKey = '';
    $('ai-key-input').value = '';
    saveProgress(state);
    renderAiModeBadge();
    toast('API key cleared');
  });
  document.querySelectorAll('.quick-chip').forEach((c) => {
    c.addEventListener('click', () => sendTutorMessage(c.dataset.prompt));
  });
  $('btn-tutor-send').addEventListener('click', () => sendTutorMessage());
  $('tutor-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendTutorMessage();
    }
  });
  $('btn-tutor-record').addEventListener('click', () => {
    if (tutorRec) return tutorRec.stop();
    if (!isRecognitionSupported()) return toast('Mic not supported in this browser — type instead.');
    $('btn-tutor-record').classList.add('is-recording');
    $('tutor-record-label').textContent = 'Stop';
    tutorRec = createRecognizer({
      onInterim: (t) => ($('tutor-input').value = t),
      onError: (m) => toast(m),
      onEnd: () => {
        $('btn-tutor-record').classList.remove('is-recording');
        $('tutor-record-label').textContent = 'Speak';
        tutorRec = null;
      },
    });
    tutorRec.start();
  });

  // Roleplay
  $('btn-rp-restart').addEventListener('click', startRoleplay);
  $('btn-rp-replay').addEventListener('click', startRoleplay);
  $('btn-rp-next-scenario').addEventListener('click', () => {
    const idx = ROLEPLAYS.findIndex((r) => r.id === activeRpId);
    activeRpId = ROLEPLAYS[(idx + 1) % ROLEPLAYS.length].id;
    renderRoleplayPicker();
    startRoleplay();
  });
  $('btn-rp-hint').addEventListener('click', () => {
    $('rp-hint-text').hidden = !$('rp-hint-text').hidden;
  });
  $('btn-rp-sample').addEventListener('click', () => {
    $('rp-sample-text').hidden = !$('rp-sample-text').hidden;
  });
  $('btn-rp-send').addEventListener('click', sendRoleplayReply);
  $('rp-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendRoleplayReply();
    }
  });
  $('btn-rp-record').addEventListener('click', () => {
    if (rpRec) return rpRec.stop();
    if (!isRecognitionSupported()) return toast('Mic not supported — type your reply instead.');
    $('btn-rp-record').classList.add('is-recording');
    $('rp-record-label').textContent = 'Stop';
    rpRec = createRecognizer({
      onInterim: (t) => ($('rp-input').value = t),
      onError: (m) => toast(m),
      onEnd: () => {
        $('btn-rp-record').classList.remove('is-recording');
        $('rp-record-label').textContent = 'Speak';
        rpRec = null;
      },
    });
    rpRec.start();
  });

  // Studio
  $('voice-select').addEventListener('change', (e) => {
    state.prefs.voiceName = e.target.value;
    saveProgress(state);
  });
  document.querySelectorAll('.speed-btn').forEach((b) => {
    b.addEventListener('click', () => {
      state.prefs.rate = Number(b.dataset.rate);
      saveProgress(state);
      document.querySelectorAll('.speed-btn').forEach((x) => x.classList.toggle('is-active', x === b));
    });
  });
  $('btn-listen').addEventListener('click', () => {
    const p = filteredPhrases()[studioIndex];
    if (p) speak(p.text);
  });
  $('btn-prev').addEventListener('click', () => {
    studioIndex -= 1;
    renderStudioPhrase();
  });
  $('btn-next').addEventListener('click', () => {
    studioIndex += 1;
    renderStudioPhrase();
  });
  $('btn-toggle-guides').addEventListener('click', () => {
    state.prefs.showIpa = !state.prefs.showIpa;
    saveProgress(state);
    $('phrase-guides').hidden = !state.prefs.showIpa;
  });
  $('btn-toggle-type').addEventListener('click', () => {
    $('studio-typed-drawer').hidden = !$('studio-typed-drawer').hidden;
  });
  $('btn-check-typed').addEventListener('click', () => {
    const p = filteredPhrases()[studioIndex];
    const val = $('studio-typed-input').value.trim();
    if (!val) return toast('Type the sentence first.');
    showStudioFeedback(p, val);
  });
  $('btn-record').addEventListener('click', () => {
    if (studioRec) return studioRec.stop();
    if (!isRecognitionSupported()) return toast('Mic not supported — click Type to practice.');
    const p = filteredPhrases()[studioIndex];
    $('btn-record').classList.add('is-recording');
    $('studio-waveform').classList.add('is-active');
    $('record-label').textContent = 'Stop';
    studioRecStart = Date.now();
    studioRec = createRecognizer({
      onInterim: (t) => ($('studio-status').textContent = `Listening: "${t}"`),
      onError: (m) => toast(m),
      onEnd: (finalT) => {
        $('btn-record').classList.remove('is-recording');
        $('studio-waveform').classList.remove('is-active');
        $('record-label').textContent = 'Start speaking';
        const dur = (Date.now() - studioRecStart) / 1000;
        studioRec = null;
        if (finalT) showStudioFeedback(p, finalT, dur);
      },
    });
    studioRec.start();
  });

  // Library search
  $('library-search').addEventListener('input', (e) => {
    librarySearch = e.target.value;
    renderLibrary();
  });

  // Progress
  $('daily-goal-select').addEventListener('change', (e) => {
    state.dailyGoalMinutes = Number(e.target.value);
    saveProgress(state);
    renderProgress();
    renderHome();
  });
  $('btn-export-data').addEventListener('click', () => {
    const blob = new Blob([exportProgressJson(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'speakflow-progress.json';
    a.click();
    URL.revokeObjectURL(url);
  });
  $('btn-reset-data').addEventListener('click', () => {
    if (confirm('Reset all local progress, XP, and streaks?')) {
      state = resetProgress();
      renderHeaderMeta();
      renderProgress();
      renderHome();
      toast('Progress reset');
    }
  });

  // Keyboard shortcuts on Studio
  window.addEventListener('keydown', (e) => {
    if (currentView !== 'studio') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      $('btn-record').click();
    } else if (e.key.toLowerCase() === 'l') {
      $('btn-listen').click();
    } else if (e.key === 'ArrowRight') {
      $('btn-next').click();
    }
  });

  // Header scroll-progress bar (GPU-composited transform + rAF throttled)
  const scrollBar = $('header-scroll-bar');
  if (scrollBar) {
    let scrollTicking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (scrollTicking) return;
        scrollTicking = true;
        window.requestAnimationFrame(() => {
          const doc = document.documentElement;
          const max = doc.scrollHeight - doc.clientHeight;
          const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
          scrollBar.style.transform = `scaleX(${ratio})`;
          scrollTicking = false;
        });
      },
      { passive: true }
    );
  }
}

function init() {
  renderHeaderMeta();
  renderHome();
  renderStudioFilters();
  renderStudioPhrase();
  renderLibrary();
  renderRoleplayPicker();
  startRoleplay();
  initTutorWelcome();
  renderAiModeBadge();
  bindEvents();
  populateVoices();

  $('support-indicator').textContent = isRecognitionSupported()
    ? 'Voice mic ready · Microsoft Edge neural audio ready'
    : 'Typed practice mode (mic unavailable in this browser)';
}

init();

/* ==================== PWA: SERVICE WORKER, INSTALL PROMPT & SHORTCUTS ==================== */
(function initPwa() {
  // Handle manifest shortcut query param (?view=path | tutor | roleplay | studio | progress)
  const params = new URLSearchParams(window.location.search);
  const startView = params.get('view');
  if (startView && ['home', 'path', 'avatar', 'tutor', 'roleplay', 'studio', 'progress'].includes(startView)) {
    setView(startView);
  }

  // Register offline-capable service worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
        // Ignore registration errors in restricted contexts
      });
    });
  }

  const banner = $('install-banner');
  const installBtn = $('btn-install-app');
  const dismissBtn = $('btn-install-dismiss');
  const subtitleEl = $('install-subtitle');
  if (!banner || !installBtn || !dismissBtn) return;

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone || sessionStorage.getItem('sf_install_dismissed') === '1') return;

  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    banner.hidden = false;
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) {
      toast('Tap Share → "Add to Home Screen" to install SpeakFlow');
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') {
      banner.hidden = true;
      toast('SpeakFlow installed! Check your home screen.');
    }
  });

  dismissBtn.addEventListener('click', () => {
    banner.hidden = true;
    sessionStorage.setItem('sf_install_dismissed', '1');
  });

  window.addEventListener('appinstalled', () => {
    banner.hidden = true;
    deferredPrompt = null;
    toast('SpeakFlow is ready on your home screen!');
  });

  // Gentle iOS Safari Add-to-Home-Screen banner (no beforeinstallprompt on iOS)
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isSafari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
  if (isIos && isSafari && !isStandalone) {
    if (subtitleEl) subtitleEl.textContent = 'Tap Share → "Add to Home Screen" to install';
    installBtn.textContent = 'How';
    banner.hidden = false;
  }
})();

/* ==================== ACCOUNT MANAGEMENT & AUTO CLOUD SYNC ==================== */
import {
  fetchSession,
  registerAccount,
  loginAccount,
  logoutAccount,
  pushCloudProgress,
  mergeProgress,
} from './account.js?v=20261223m';

let currentUser = null;
let accMode = 'login';
let syncTimer = null;

function setSyncLabel(text, isWarn = false) {
  const el = $('acc-sync-status');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-warn', isWarn);
}

function renderAccountCard() {
  const outEl = $('account-signed-out');
  const inEl = $('account-signed-in');
  const subEl = $('progress-subtitle');
  const headerBtn = $('btn-header-account');
  const homeAuthRow = $('home-auth-row');
  if (!outEl || !inEl) return;

  if (currentUser) {
    const initial = (currentUser.name || currentUser.email || 'U')[0].toUpperCase();
    outEl.hidden = true;
    inEl.hidden = false;
    $('acc-avatar').textContent = initial;
    $('acc-user-name').textContent = currentUser.name || 'Learner';
    $('acc-user-email').textContent = currentUser.email || '';
    if (subEl) subEl.textContent = `Synced to ${currentUser.email} — continue on any device.`;
    if (headerBtn) {
      headerBtn.textContent = initial;
      headerBtn.classList.add('is-signed-in');
      headerBtn.title = `Signed in as ${currentUser.name || currentUser.email}`;
    }
    if (homeAuthRow) homeAuthRow.hidden = true;
  } else {
    outEl.hidden = false;
    inEl.hidden = true;
    if (subEl) subEl.textContent = 'Saved locally in this browser — sign in below to sync across devices.';
    if (headerBtn) {
      headerBtn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>`;
      headerBtn.classList.remove('is-signed-in');
      headerBtn.title = 'Account & Sign in';
    }
    if (homeAuthRow) homeAuthRow.hidden = false;
  }
}

function showAccMsg(msg, isOk = false) {
  const el = $('acc-msg');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('is-ok', isOk);
  el.hidden = !msg;
}

function scheduleCloudSync() {
  if (!currentUser) return;
  setSyncLabel('Syncing...', false);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      await pushCloudProgress(state);
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setSyncLabel(`Synced to cloud · ${time}`, false);
    } catch {
      setSyncLabel('Offline — saved locally, will sync later', true);
    }
  }, 1200);
}

function setAccountMode(mode) {
  accMode = mode;
  $('tab-acc-login')?.classList.toggle('is-active', mode === 'login');
  $('tab-acc-register')?.classList.toggle('is-active', mode === 'register');
  if ($('acc-name-wrap')) $('acc-name-wrap').hidden = mode !== 'register';
  if ($('btn-acc-submit')) $('btn-acc-submit').textContent = mode === 'register' ? 'Create account' : 'Sign in';
  if ($('acc-password')) {
    $('acc-password').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  }
  showAccMsg('');
}

(function initAccount() {
  const form = $('account-form');
  if (!form) return;

  const openAccount = () => {
    setView('progress');
    if (!currentUser) {
      setTimeout(() => $('acc-email')?.focus({ preventScroll: false }), 120);
    }
  };
  $('btn-header-account')?.addEventListener('click', openAccount);
  $('btn-home-login')?.addEventListener('click', openAccount);

  // Tab switch
  document.querySelectorAll('[data-acc-mode]').forEach((tab) => {
    tab.addEventListener('click', () => setAccountMode(tab.dataset.accMode));
  });

  // Submit sign in / create account
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAccMsg('');
    const name = $('acc-name').value.trim();
    const email = $('acc-email').value.trim();
    const password = $('acc-password').value;
    const btn = $('btn-acc-submit');
    btn.disabled = true;

    try {
      const result =
        accMode === 'register'
          ? await registerAccount({ name, email, password, progress: state })
          : await loginAccount({ email, password });

      currentUser = result.user;
      if (result.progress) {
        state = mergeProgress(state, result.progress);
        saveProgress(state);
        await pushCloudProgress(state).catch(() => {});
      } else {
        await pushCloudProgress(state).catch(() => {});
      }
      renderHeaderMeta();
      renderHome();
      renderProgress();
      renderAccountCard();
      setSyncLabel('Synced to cloud', false);
      $('acc-password').value = '';
      toast(accMode === 'register' ? 'Account created & progress saved!' : `Welcome back, ${currentUser.name}!`);
    } catch (err) {
      showAccMsg(err.message || 'Could not sign in.');
    } finally {
      btn.disabled = false;
    }
  });

  // Manual sync
  $('btn-acc-sync')?.addEventListener('click', async () => {
    if (!currentUser) return;
    setSyncLabel('Syncing...', false);
    try {
      const session = await fetchSession();
      if (session.progress) {
        state = mergeProgress(state, session.progress);
        saveProgress(state);
      }
      await pushCloudProgress(state);
      renderHeaderMeta();
      renderHome();
      renderProgress();
      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setSyncLabel(`Synced to cloud · ${time}`, false);
      toast('Progress synced!');
    } catch {
      setSyncLabel('Offline — saved locally', true);
      toast('Offline right now — saved locally.');
    }
  });

  // Sign out
  $('btn-acc-logout')?.addEventListener('click', async () => {
    try {
      await logoutAccount();
    } catch {
      // ignore
    }
    currentUser = null;
    clearTimeout(syncTimer);
    renderAccountCard();
    toast('Signed out. Local progress is still on this device.');
  });

  // Hook automatic cloud sync into localStorage writes for progress
  const origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function patchedSetItem(key, value) {
    origSetItem.call(this, key, value);
    if (key === 'speakflow_progress_v1' && currentUser) {
      scheduleCloudSync();
    }
  };

  // Restore session silently on load
  fetchSession()
    .then((data) => {
      if (data?.user) {
        currentUser = data.user;
        if (data.progress) {
          state = mergeProgress(state, data.progress);
          origSetItem.call(localStorage, 'speakflow_progress_v1', JSON.stringify(state));
        }
        renderHeaderMeta();
        renderHome();
        if (currentView === 'progress') renderProgress();
        renderAccountCard();
        setSyncLabel('Synced to cloud', false);
      }
    })
    .catch(() => {
      // Offline on load — stay on local progress silently
    });

  // Initialize non-AI scripted Maya Avatar Chat feature
  avatarFeature = initAvatarFeature({
    getPrefs: () => state.prefs,
    toast,
    onSessionComplete: (report, xpEarned) => {
      recordPractice(state, {
        phraseId: `maya-${report.scenarioId}`,
        title: `Maya Chat: ${report.scenarioTitle}`,
        score: report.overallScore,
        wpm: report.avgWpm || 0,
        durationSeconds: Math.max(30, report.elapsedSeconds || 300),
      });
      state.xp = (state.xp || 0) + Math.max(0, (xpEarned || 0) - 10);
      saveProgress(state);
      renderHeaderMeta();
      renderHome();
      if (currentView === 'progress') renderProgress();
    },
  });
})();

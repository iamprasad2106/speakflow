const SpeechRecognitionCtor =
  typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition || null
    : null;

export const EDGE_VOICES = [
  { id: 'en-US-AvaNeural', label: 'Ava · US English (female)', lang: 'en-US' },
  { id: 'en-US-AndrewNeural', label: 'Andrew · US English (male)', lang: 'en-US' },
  { id: 'en-US-EmmaNeural', label: 'Emma · US English (female)', lang: 'en-US' },
  { id: 'en-US-BrianNeural', label: 'Brian · US English (male)', lang: 'en-US' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia · UK English (female)', lang: 'en-GB' },
  { id: 'en-GB-RyanNeural', label: 'Ryan · UK English (male)', lang: 'en-GB' },
  { id: 'en-IN-NeerjaNeural', label: 'Neerja · Indian English (female)', lang: 'en-IN' },
  { id: 'en-IN-PrabhatNeural', label: 'Prabhat · Indian English (male)', lang: 'en-IN' },
  { id: 'en-AU-NatashaNeural', label: 'Natasha · Australian English (female)', lang: 'en-AU' },
  {
    id: 'en-AU-WilliamMultilingualNeural',
    label: 'William · Australian English (male)',
    lang: 'en-AU',
  },
];

export const DEFAULT_EDGE_VOICE = 'en-US-AvaNeural';
const MAX_TTS_TEXT_LENGTH = 600;

let activeAudio = null;
let activeAudioCleanup = null;
let playbackVersion = 0;

export function getEdgeVoiceId(voiceName = '') {
  return EDGE_VOICES.some((voice) => voice.id === voiceName) ? voiceName : DEFAULT_EDGE_VOICE;
}

export function isRecognitionSupported() {
  return Boolean(SpeechRecognitionCtor);
}

export function isSynthesisSupported() {
  return (
    typeof window !== 'undefined' &&
    (typeof window.Audio !== 'undefined' || 'speechSynthesis' in window)
  );
}

export function getEnglishVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
  // Prefer crisp natural voices first when using the browser fallback
  return english.sort((a, b) => {
    const score = (v) => {
      const n = v.name.toLowerCase();
      let s = 0;
      if (
        n.includes('natural') ||
        n.includes('neural') ||
        n.includes('samantha') ||
        n.includes('serena') ||
        n.includes('daniel') ||
        n.includes('google')
      ) {
        s += 4;
      }
      if (v.localService) s += 1;
      if (/en-US|en-GB|en-IN|en-AU/i.test(v.lang)) s += 2;
      return s;
    };
    return score(b) - score(a);
  });
}

function cleanupActiveAudio() {
  if (activeAudioCleanup) {
    const cleanup = activeAudioCleanup;
    activeAudioCleanup = null;
    cleanup();
  }
  if (activeAudio) {
    const audio = activeAudio;
    activeAudio = null;
    try {
      audio.pause();
    } catch {
      // ignore
    }
    try {
      audio.removeAttribute('src');
      audio.load();
    } catch {
      // ignore
    }
  }
}

function speakWithBrowserVoice(text, { rate = 1.0, voiceName = '', onStart, onEnd, onError } = {}, version) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onError?.('Audio playback is not supported in this browser.');
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = Math.max(0.5, Math.min(2, Number(rate) || 1));
  utterance.pitch = 1.0;

  const voices = getEnglishVoices();
  const chosen =
    voices.find((v) => v.name === voiceName) ||
    voices.find((v) => v.lang === 'en-US') ||
    voices[0];

  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang;
  } else {
    utterance.lang = 'en-US';
  }

  utterance.onstart = () => {
    if (version === playbackVersion) onStart?.();
  };
  utterance.onend = () => {
    if (version === playbackVersion) onEnd?.();
  };
  utterance.onerror = (e) => {
    if (version !== playbackVersion) return;
    if (e.error !== 'interrupted' && e.error !== 'canceled') {
      onError?.('Could not play audio on this device.');
    }
    onEnd?.();
  };

  window.speechSynthesis.speak(utterance);
  return true;
}

export function speakText(text, { rate = 1.0, voiceName = '', onStart, onEnd, onError } = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) return false;

  if (typeof window === 'undefined') {
    onError?.('Audio playback is not supported in this browser.');
    return false;
  }

  stopSpeaking();
  const version = playbackVersion;

  // Primary: stream Microsoft Edge neural TTS from our Cloudflare Pages Function.
  if (typeof window.Audio !== 'undefined') {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    const safeRate = Math.max(0.5, Math.min(2, Number(rate) || 1));
    audio.playbackRate = safeRate;
    audio.defaultPlaybackRate = safeRate;
    activeAudio = audio;

    let started = false;
    let finished = false;

    const detach = () => {
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onAudioError);
    };

    const release = () => {
      detach();
      if (activeAudio === audio) {
        activeAudio = null;
        activeAudioCleanup = null;
      }
    };

    const finish = (errorMessage) => {
      if (finished) return;
      finished = true;
      release();
      if (version !== playbackVersion) return;
      if (errorMessage) onError?.(errorMessage);
      onEnd?.();
    };

    const fallbackToBrowser = () => {
      if (finished) return;
      finished = true;
      release();
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // ignore
      }
      if (version !== playbackVersion) return;
      speakWithBrowserVoice(clean, { rate: safeRate, voiceName, onStart, onEnd, onError }, version);
    };

    const onPlaying = () => {
      if (started || finished) return;
      started = true;
      if (version === playbackVersion) onStart?.();
    };

    const onEnded = () => {
      finish();
    };

    const onAudioError = () => {
      if (version !== playbackVersion || finished) return;
      if (started) {
        finish('Audio stopped unexpectedly — check your connection.');
      } else {
        fallbackToBrowser();
      }
    };

    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onAudioError);

    activeAudioCleanup = () => {
      finished = true;
      detach();
    };

    const voice = getEdgeVoiceId(voiceName);
    const ttsUrl =
      `/api/tts?text=${encodeURIComponent(clean.slice(0, MAX_TTS_TEXT_LENGTH))}` +
      `&voice=${encodeURIComponent(voice)}`;
    audio.src = ttsUrl;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (version !== playbackVersion || finished) return;
        // Network failure, blocked playback, or a static host without /api/tts.
        fallbackToBrowser();
      });
    }
    return true;
  }

  return speakWithBrowserVoice(clean, { rate, voiceName, onStart, onEnd, onError }, version);
}

export function stopSpeaking() {
  playbackVersion += 1;
  cleanupActiveAudio();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function createRecognizer({ lang = 'en-US', onInterim, onResult, onError, onEnd } = {}) {
  if (!SpeechRecognitionCtor) return null;

  const recognition = new SpeechRecognitionCtor();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += piece + ' ';
      } else {
        interim += piece;
      }
    }
    onInterim?.((finalTranscript + interim).trim());
    onResult?.(finalTranscript.trim(), interim.trim());
  };

  recognition.onerror = (event) => {
    const messages = {
      'not-allowed':
        'Microphone access was blocked. Allow microphone permission or use the typed fallback below.',
      'no-speech': 'No speech detected yet—try speaking closer to your microphone.',
      'audio-capture': 'No microphone was found on this device. You can type your response instead.',
      network: 'Speech recognition needed a network connection. Try again or type your response.',
    };
    if (event.error !== 'aborted') {
      onError?.(messages[event.error] || `Voice input stopped (${event.error}).`);
    }
  };

  recognition.onend = () => {
    onEnd?.(finalTranscript.trim());
  };

  return {
    start() {
      finalTranscript = '';
      recognition.start();
    },
    stop() {
      try {
        recognition.stop();
      } catch {
        // Already stopped
      }
    },
    getFinalTranscript() {
      return finalTranscript.trim();
    },
  };
}

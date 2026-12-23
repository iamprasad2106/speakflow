const SpeechRecognitionCtor =
  typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition || null
    : null;

export function isRecognitionSupported() {
  return Boolean(SpeechRecognitionCtor);
}

export function isSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getEnglishVoices() {
  if (!isSynthesisSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
  // Prefer crisp natural voices first
  return english.sort((a, b) => {
    const score = (v) => {
      const n = v.name.toLowerCase();
      let s = 0;
      if (n.includes('natural') || n.includes('neural') || n.includes('samantha') || n.includes('serena') || n.includes('daniel') || n.includes('google')) s += 4;
      if (v.localService) s += 1;
      if (/en-US|en-GB|en-IN|en-AU/i.test(v.lang)) s += 2;
      return s;
    };
    return score(b) - score(a);
  });
}

export function speakText(text, { rate = 1.0, voiceName = '', onStart, onEnd, onError } = {}) {
  if (!isSynthesisSupported()) {
    onError?.('Audio playback is not supported in this browser.');
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = rate;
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

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = (e) => {
    if (e.error !== 'interrupted' && e.error !== 'canceled') {
      onError?.('Could not play audio on this device.');
    }
    onEnd?.();
  };

  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking() {
  if (isSynthesisSupported()) {
    window.speechSynthesis.cancel();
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
      'not-allowed': 'Microphone access was blocked. Allow microphone permission or use the typed fallback below.',
      'no-speech': 'No speech detected yet—try speaking closer to your microphone.',
      'audio-capture': 'No microphone was found on this device. You can type your response instead.',
      network: 'Speech recognition needed a network connection. Try again or type your response.',
    };
    if (event.error !== 'aborted') {
      onError?.(messages[event.error] || `Voice input stopped (${event.error}).`);
    }
  };

  recognition.onend = () => {
    onEnd?.((finalTranscript).trim());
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

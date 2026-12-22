export function isSpeechSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function stopSpeech() {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech cancel errors
  }
}

function selectVoice(voices, lang) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const target = lang === 'hi' ? 'hi' : 'en';
  const preferredLocale = lang === 'hi' ? 'hi-in' : 'en-in';

  const exact = voices.find(
    (v) => typeof v.lang === 'string' && v.lang.toLowerCase() === preferredLocale
  );
  if (exact) return exact;

  const sameLang = voices.find(
    (v) => typeof v.lang === 'string' && v.lang.toLowerCase().startsWith(target)
  );
  return sameLang || null;
}

/**
 * Reads text aloud using the browser's Web Speech API at a calm 0.9x rate.
 *
 * @param {string} text
 * @param {'en' | 'hi'} lang
 * @param {{ onStart?: () => void, onEnd?: () => void, onError?: () => void }} [callbacks]
 * @returns {{ ok: boolean, reason?: 'unsupported' | 'empty', warning?: 'no_hindi_voice' }}
 */
export function speakText(text, lang = 'en', callbacks = {}) {
  if (!isSpeechSupported()) {
    return { ok: false, reason: 'unsupported' };
  }

  const content = typeof text === 'string' ? text.trim() : '';
  if (!content) {
    return { ok: false, reason: 'empty' };
  }

  stopSpeech();

  const utterance = new window.SpeechSynthesisUtterance(content);
  utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
  utterance.rate = 0.9;
  utterance.pitch = 1;

  const voices = window.speechSynthesis.getVoices() || [];
  const chosenVoice = selectVoice(voices, lang);
  let warning;

  if (chosenVoice) {
    utterance.voice = chosenVoice;
  } else if (lang === 'hi' && voices.length > 0) {
    warning = 'no_hindi_voice';
  }

  utterance.onstart = () => callbacks.onStart?.();
  utterance.onend = () => callbacks.onEnd?.();
  utterance.onerror = () => callbacks.onError?.();

  try {
    window.speechSynthesis.speak(utterance);
    return warning ? { ok: true, warning } : { ok: true };
  } catch {
    callbacks.onError?.();
    return { ok: false, reason: 'unsupported' };
  }
}

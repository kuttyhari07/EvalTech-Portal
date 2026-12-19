import { LANGUAGE_META, SupportedLanguage } from '../i18n/translations';

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speech synthesis cancellation errors
    }
  }
}

export function speakText(text: string, language: SupportedLanguage = 'en'): boolean {
  if (!isSpeechSupported() || !text || !text.trim()) {
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const targetLocale = LANGUAGE_META[language]?.speechLocale || 'en-US';
    const langPrefix = targetLocale.split('-')[0].toLowerCase();

    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = targetLocale;
    utterance.rate = 0.95;
    utterance.pitch = 1.0;

    const voices = synth.getVoices();
    if (voices && voices.length > 0) {
      const exactVoice = voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase());
      const prefixVoice = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
      if (exactVoice) utterance.voice = exactVoice;
      else if (prefixVoice) utterance.voice = prefixVoice;
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

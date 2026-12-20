import { LANGUAGE_META, SupportedLanguage } from '../i18n/translations';

let cachedVoices: SpeechSynthesisVoice[] = [];

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const loadVoices = () => {
    try {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    } catch {
      cachedVoices = [];
    }
  };
  loadVoices();
  if (typeof window.speechSynthesis.addEventListener === 'function') {
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
  }
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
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

function pickBestVoice(voices: SpeechSynthesisVoice[], targetLocale: string): SpeechSynthesisVoice | undefined {
  const exactLower = targetLocale.toLowerCase();
  const prefix = exactLower.split('-')[0];

  const matching = voices.filter(
    (v) => v.lang.toLowerCase() === exactLower || v.lang.toLowerCase().startsWith(prefix)
  );
  if (matching.length === 0) return undefined;

  // Prefer natural / Google / Microsoft Online neural voices when available
  const preferred = matching.find((v) =>
    /natural|neural|google|online|microsoft/i.test(v.name)
  );
  if (preferred) return preferred;

  return matching.find((v) => v.lang.toLowerCase() === exactLower) || matching[0];
}

export interface SpeakOptions {
  onStart?: () => void;
  onEnd?: () => void;
}

export function speakText(
  text: string,
  language: SupportedLanguage = 'en',
  options?: SpeakOptions
): boolean {
  if (!isSpeechSupported() || !text || !text.trim()) {
    options?.onEnd?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const targetLocale = LANGUAGE_META[language]?.speechLocale || 'en-US';
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = targetLocale;
    utterance.rate = 0.96;
    utterance.pitch = 1.0;

    const liveVoices = synth.getVoices();
    const pool = liveVoices && liveVoices.length > 0 ? liveVoices : cachedVoices;
    const bestVoice = pickBestVoice(pool, targetLocale);
    if (bestVoice) {
      utterance.voice = bestVoice;
    }

    utterance.onstart = () => options?.onStart?.();
    utterance.onend = () => options?.onEnd?.();
    utterance.onerror = () => options?.onEnd?.();

    synth.speak(utterance);
    return true;
  } catch {
    options?.onEnd?.();
    return false;
  }
}

/**
 * Extracts a concise, human-friendly summary of the active screen for full-site AI narration.
 */
export function extractActivePageSpeechText(): string {
  if (typeof document === 'undefined') return '';

  // Prioritize modal dialog if currently open
  const root: Element =
    document.querySelector('[role="dialog"]') ||
    document.querySelector('main') ||
    document.body;

  const nodes = Array.from(
    root.querySelectorAll('h1, h2, h3, [role="alert"], p')
  ).filter((el) => {
    if ((el as HTMLElement).closest('[data-voice-assistant="true"]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return txt.length > 2;
  });

  const seen = new Set<string>();
  const parts: string[] = [];
  for (const node of nodes) {
    const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!seen.has(txt)) {
      seen.add(txt);
      parts.push(txt);
    }
    if (parts.join('. ').length > 650 || parts.length >= 7) break;
  }

  return parts.join('. ');
}

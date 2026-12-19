import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  LANGUAGE_META,
  SupportedLanguage,
  TranslationKey,
  translations,
} from '../i18n/translations';
import { speakText, stopSpeaking } from '../utils/tts';

interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  speechLocale: string;
  autoSpeak: boolean;
  setAutoSpeak: (enabled: boolean) => void;
  speak: (text: string) => boolean;
  stopVoice: () => void;
  showOnboarding: boolean;
  openOnboarding: () => void;
  closeOnboarding: (markDone?: boolean) => void;
}

const LANG_STORAGE_KEY = 'evaltech_language';
const AUTO_SPEAK_KEY = 'evaltech_auto_speak';
const ONBOARDING_DONE_KEY = 'evaltech_onboarding_done';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY) as SupportedLanguage | null;
      if (saved && saved in translations) return saved;
    } catch {}
    return 'en';
  });

  const [autoSpeak, setAutoSpeakState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_SPEAK_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ONBOARDING_DONE_KEY) !== 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = LANGUAGE_META[language]?.speechLocale || 'en';
    }
  }, [language]);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {}
  }, []);

  const setAutoSpeak = useCallback((enabled: boolean) => {
    setAutoSpeakState(enabled);
    if (!enabled) stopSpeaking();
    try {
      localStorage.setItem(AUTO_SPEAK_KEY, String(enabled));
    } catch {}
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const dict = translations[language] || translations.en;
      let text: string = dict[key] || translations.en[key] || key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [language]
  );

  const speak = useCallback(
    (text: string): boolean => {
      return speakText(text, language);
    },
    [language]
  );

  const openOnboarding = useCallback(() => {
    setShowOnboarding(true);
  }, []);

  const closeOnboarding = useCallback((markDone = true) => {
    stopSpeaking();
    setShowOnboarding(false);
    if (markDone) {
      try {
        localStorage.setItem(ONBOARDING_DONE_KEY, 'true');
      } catch {}
    }
  }, []);

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        speechLocale: LANGUAGE_META[language].speechLocale,
        autoSpeak,
        setAutoSpeak,
        speak,
        stopVoice: stopSpeaking,
        showOnboarding,
        openOnboarding,
        closeOnboarding,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextValue => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
};

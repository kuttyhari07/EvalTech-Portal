import React, { useId } from 'react';
import { Globe, Volume2, VolumeX, HelpCircle } from 'lucide-react';
import { LANGUAGE_META, SupportedLanguage } from '../../i18n/translations';
import { useLanguage } from '../../context/LanguageContext';

interface LanguageSwitcherProps {
  dark?: boolean;
  showGuideButton?: boolean;
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  dark = false,
  showGuideButton = true,
  compact = false,
}) => {
  const selectId = useId();
  const { language, setLanguage, autoSpeak, setAutoSpeak, openOnboarding, t } = useLanguage();

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <div
        className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-xs ${
          dark
            ? 'bg-midnight-900 border-midnight-700 text-pearl-100'
            : 'bg-white border-pearl-300 text-midnight-800'
        }`}
      >
        <Globe className={`w-3.5 h-3.5 shrink-0 ${dark ? 'text-indigo-glow' : 'text-indigo-brand'}`} aria-hidden="true" />
        <label htmlFor={selectId} className="sr-only">
          {t('nav.language')}
        </label>
        <select
          id={selectId}
          aria-label={t('nav.language')}
          value={language}
          onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
          className={`bg-transparent font-semibold text-[11px] sm:text-xs focus:outline-none cursor-pointer pr-1 ${
            dark ? 'text-white' : 'text-midnight-900'
          }`}
        >
          {(Object.keys(LANGUAGE_META) as SupportedLanguage[]).map((code) => (
            <option
              key={code}
              value={code}
              className="bg-white text-midnight-900"
            >
              {compact ? LANGUAGE_META[code].nativeName : `${LANGUAGE_META[code].nativeName} (${LANGUAGE_META[code].label})`}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        onClick={() => setAutoSpeak(!autoSpeak)}
        aria-label={autoSpeak ? t('nav.voiceOn') : t('nav.voiceOff')}
        title={autoSpeak ? t('nav.voiceOn') : t('nav.voiceOff')}
        className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
          autoSpeak
            ? dark
              ? 'bg-indigo-600/30 border-indigo-400 text-indigo-200'
              : 'bg-indigo-50 border-indigo-200 text-indigo-brand'
            : dark
            ? 'bg-midnight-900 border-midnight-700 text-pearl-400'
            : 'bg-white border-pearl-300 text-midnight-500'
        }`}
      >
        {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
      </button>

      {showGuideButton && (
        <button
          type="button"
          onClick={openOnboarding}
          aria-label={t('nav.replayGuide')}
          title={t('nav.replayGuide')}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors shrink-0 ${
            dark
              ? 'bg-midnight-900 border-midnight-700 text-pearl-200 hover:text-white'
              : 'bg-white border-pearl-300 text-midnight-700 hover:bg-pearl-50'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5 text-indigo-brand" />
          {!compact && <span className="hidden xl:inline">{t('nav.guide')}</span>}
        </button>
      )}
    </div>
  );
};

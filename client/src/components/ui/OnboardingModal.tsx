import React, { useState, useEffect } from 'react';
import {
  Globe,
  FileText,
  ShieldCheck,
  Sparkles,
  BarChart3,
  Volume2,
  X,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LANGUAGE_META, SupportedLanguage } from '../../i18n/translations';
import { Button } from './Button';

export const OnboardingModal: React.FC = () => {
  const {
    showOnboarding,
    closeOnboarding,
    t,
    language,
    setLanguage,
    speak,
    stopVoice,
  } = useLanguage();

  const [step, setStep] = useState(0);

  useEffect(() => {
    if (showOnboarding) {
      setStep(0);
    }
  }, [showOnboarding]);

  if (!showOnboarding) return null;

  const steps = [
    {
      icon: Globe,
      title: t('onboarding.step1Title'),
      desc: t('onboarding.step1Desc'),
    },
    {
      icon: FileText,
      title: t('onboarding.step2Title'),
      desc: t('onboarding.step2Desc'),
    },
    {
      icon: ShieldCheck,
      title: t('onboarding.step3Title'),
      desc: t('onboarding.step3Desc'),
    },
    {
      icon: Sparkles,
      title: t('onboarding.step4Title'),
      desc: t('onboarding.step4Desc'),
    },
    {
      icon: BarChart3,
      title: t('onboarding.step5Title'),
      desc: t('onboarding.step5Desc'),
    },
  ];

  const current = steps[step];
  const Icon = current.icon;
  const isLast = step === steps.length - 1;

  const handleReadCurrentStep = () => {
    speak(`${current.title}. ${current.desc}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-midnight-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-step-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-pearl-200 shadow-2xl overflow-hidden animate-fadeIn">
        {/* Top Banner */}
        <div className="bg-gradient-to-r from-midnight-950 to-indigo-900 text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-indigo-300">
              {t('onboarding.stepCounter', { step: step + 1, total: steps.length })}
            </p>
            <h2 className="text-base sm:text-lg font-extrabold truncate">
              {t('onboarding.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => closeOnboarding(true)}
            aria-label={t('onboarding.skip')}
            className="p-1.5 rounded-lg text-pearl-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Dots */}
        <div className="px-4 sm:px-6 pt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Step ${idx + 1}`}
                onClick={() => {
                  stopVoice();
                  setStep(idx);
                }}
                className={`h-2 rounded-full transition-all ${
                  idx === step
                    ? 'w-7 bg-indigo-brand'
                    : idx < step
                    ? 'w-2.5 bg-emerald-500'
                    : 'w-2.5 bg-pearl-300'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            data-testid="onboarding-speak-btn"
            onClick={handleReadCurrentStep}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-brand border border-indigo-200 text-xs font-bold hover:bg-indigo-100 transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{t('onboarding.readAloud')}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-brand flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h3 id="onboarding-step-title" className="text-sm sm:text-base font-extrabold text-midnight-950">
                {current.title}
              </h3>
              <p className="text-xs sm:text-sm text-midnight-700 leading-relaxed">
                {current.desc}
              </p>
            </div>
          </div>

          {/* On Step 1 allow one-tap language switching inside onboarding */}
          {step === 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {(Object.keys(LANGUAGE_META) as SupportedLanguage[]).map((code) => {
                const active = language === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    className={`px-2.5 py-2 rounded-xl border text-xs font-bold transition-all text-center ${
                      active
                        ? 'bg-indigo-brand text-white border-indigo-brand shadow-sm'
                        : 'bg-pearl-50 text-midnight-800 border-pearl-200 hover:border-indigo-300'
                    }`}
                  >
                    <span className="block">{LANGUAGE_META[code].nativeName}</span>
                    <span className={`text-[10px] ${active ? 'text-indigo-100' : 'text-midnight-500'}`}>
                      {LANGUAGE_META[code].label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-pearl-50 border-t border-pearl-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => closeOnboarding(true)}
            className="text-xs font-semibold text-midnight-600 hover:text-midnight-900"
          >
            {t('onboarding.skip')}
          </button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
                onClick={() => {
                  stopVoice();
                  setStep((s) => Math.max(0, s - 1));
                }}
              >
                {t('onboarding.prev')}
              </Button>
            )}
            {!isLast ? (
              <Button
                type="button"
                variant="electric"
                size="sm"
                rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                onClick={() => {
                  stopVoice();
                  setStep((s) => Math.min(steps.length - 1, s + 1));
                }}
              >
                {t('onboarding.next')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => closeOnboarding(true)}
              >
                {t('onboarding.finish')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

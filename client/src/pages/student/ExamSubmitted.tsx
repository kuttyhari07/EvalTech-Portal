import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CheckCircle2, Home, Power, Volume2 } from 'lucide-react';

export const StudentExamSubmitted: React.FC = () => {
  const { code } = useParams<{ code: string }>();
  const { t, speak, autoSpeak } = useLanguage();
  const [result, setResult] = useState<any>(null);
  const [malpracticeStatus, setMalpracticeStatus] = useState<any>(null);

  const isSEB =
    typeof navigator !== 'undefined' &&
    (navigator.userAgent.includes('SEB') || navigator.userAgent.includes('SafeExamBrowser'));

  useEffect(() => {
    let malpTerminated = false;
    const malpStored = sessionStorage.getItem('evaltech_malpractice_status');
    if (malpStored) {
      try {
        const parsedM = JSON.parse(malpStored);
        setMalpracticeStatus(parsedM);
        malpTerminated = Boolean(parsedM?.terminated);
      } catch {}
    } else {
      // Fire festive confetti animation only on normal non-malpractice submissions
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
      });
    }

    const stored = sessionStorage.getItem('evaltech_submission_result');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        setResult(parsed.result);
        if (autoSpeak && parsed.result) {
          speak(
            `${malpTerminated ? t('result.autoSubmittedTitle') : t('result.submittedTitle')}. ${t('result.totalScore')}: ${parsed.result.totalScore}/${parsed.result.maxScore}, ${parsed.result.percentage}%. ${parsed.result.isPassed ? t('result.passed') : t('result.notPassed')}.`
          );
        }
      } catch {}
    } else if (autoSpeak) {
      speak(malpTerminated ? `${t('result.autoSubmittedTitle')}. ${t('result.autoSubmittedSub')}` : `${t('result.submittedTitle')}. ${t('result.submittedSub')}`);
    }
  }, [autoSpeak, speak, t]);

  return (
    <div className="min-h-screen bg-pearl-50 flex flex-col justify-center py-8 sm:py-12 px-3 sm:px-6 lg:px-8 overflow-x-hidden">
      <div className="flex justify-center mb-4">
        <LanguageSwitcher showGuideButton />
      </div>
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="shadow-2xl border-pearl-200 overflow-hidden text-center">
          {/* Header banner */}
          {malpracticeStatus?.terminated ? (
            <div className="bg-gradient-to-r from-rose-700 to-rose-900 py-8 text-white px-6">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center mx-auto mb-3 shadow-inner">
                <Power className="w-10 h-10 text-white" />
              </div>
              <h2 className="text-xl font-extrabold tracking-tight">{t('result.autoSubmittedTitle')}</h2>
              <p className="text-xs text-rose-200 mt-1">
                {t('result.autoSubmittedSub')}
              </p>
            </div>
          ) : (
            <div className="bg-gradient-to-r from-emerald-600 to-indigo-brand py-8 text-white px-6">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center mx-auto mb-3 shadow-inner">
                <CheckCircle2 className="w-10 h-10 text-white" />
              </div>
              <h2 className="text-xl font-extrabold tracking-tight">{t('result.submittedTitle')}</h2>
              <p className="text-xs text-white/80 mt-1">
                {t('result.submittedSub')}
              </p>
            </div>
          )}

          <CardContent className="pt-6 pb-8 space-y-6">
            {/* Malpractice Incident Details if Terminated */}
            {malpracticeStatus?.terminated && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-left space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-900 block">
                  AI Proctoring Incident Log (5 Strikes)
                </span>
                <p className="text-xs text-rose-800 leading-relaxed">
                  Your session was automatically locked and submitted because the AI Face & Voice detector logged 5 consecutive malpractice infractions.
                </p>
                {malpracticeStatus.violations && (
                  <div className="space-y-1.5 pt-1">
                    {malpracticeStatus.violations.map((v: any, idx: number) => (
                      <div
                        key={idx}
                        className="text-[10px] p-2 rounded bg-white border border-rose-200 text-rose-900 flex items-center justify-between"
                      >
                        <span>
                          Strike {v.strikeNumber || idx + 1}: <strong>{v.title}</strong>
                        </span>
                        <span className="text-rose-500 font-mono text-[9px]">
                          {new Date(v.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* If Results were released immediately */}
            {result ? (
              <div className="space-y-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-midnight-600">
                  Instant Automated Result
                </span>
                <div className="p-4 rounded-2xl bg-pearl-50 border border-pearl-200">
                  <div className="text-3xl font-extrabold text-midnight-950">
                    {result.totalScore} / {result.maxScore}
                  </div>
                  <div className="text-sm font-bold text-indigo-brand mt-0.5">
                    {result.percentage}% Score
                  </div>
                  <div className="mt-3 flex flex-col items-center gap-2">
                    <Badge variant={result.isPassed ? 'success' : 'danger'}>
                      {result.isPassed ? t('result.passed') : t('result.notPassed')}
                    </Badge>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Volume2 className="w-3.5 h-3.5 text-indigo-brand" />}
                      onClick={() =>
                        speak(
                          `${t('result.totalScore')}: ${result.totalScore} / ${result.maxScore}. ${t('result.percentage')}: ${result.percentage}%. ${result.isPassed ? t('result.passed') : t('result.notPassed')}.`
                        )
                      }
                    >
                      {t('result.readResultAloud')}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-pearl-50 border border-pearl-200/80 text-xs text-midnight-700 space-y-1">
                <span className="font-bold text-midnight-900 block">Pending Instructor Review</span>
                <p className="leading-relaxed">
                  Your instructor has configured this examination for manual result release. You will receive an email notification when scores are made public.
                </p>
              </div>
            )}

            {isSEB ? (
              <div className="space-y-3 pt-2">
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-950 text-left flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0 text-amber-700">
                    <Power className="w-5 h-5 text-red-600" />
                  </div>
                  <div>
                    <span className="font-bold text-amber-950 text-sm block">Exit Safe Exam Browser Session</span>
                    <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                      To safely close the locked browser, click the red <strong>Power button</strong> in the bottom-right taskbar, or click the exit button below. If an exit password was set by your invigilator, you will be prompted to enter it.
                    </p>
                  </div>
                </div>

                <a href={`/exam/${code}/quit`} className="block w-full">
                  <Button
                    variant="danger"
                    size="lg"
                    className="w-full justify-center shadow-lg font-bold text-sm py-3"
                    leftIcon={<Power className="w-5 h-5" />}
                  >
                    Quit Safe Exam Browser
                  </Button>
                </a>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 pt-2">
                <Link to="/">
                  <Button variant="outline" className="w-full" leftIcon={<Home className="w-4 h-4" />}>
                    {t('nav.returnHome')}
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

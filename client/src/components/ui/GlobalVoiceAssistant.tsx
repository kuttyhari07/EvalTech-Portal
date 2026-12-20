import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Volume2, VolumeX, Mic, MicOff, Sparkles, X, Radio } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import {
  extractActivePageSpeechText,
  isSpeechRecognitionSupported,
} from '../../utils/tts';

export const GlobalVoiceAssistant: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    t,
    language,
    setLanguage,
    speechLocale,
    speak,
    stopVoice,
    isSpeaking,
    autoNarratePages,
    setAutoNarratePages,
    openOnboarding,
  } = useLanguage();

  const [isOpen, setIsOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState<string>('');
  const recognitionRef = useRef<any>(null);

  const isLiveExamRoute = location.pathname.includes('/take');

  // Auto-read screen summary on route change when Auto-Read Pages is enabled
  useEffect(() => {
    if (!autoNarratePages) return;
    const timer = setTimeout(() => {
      const text = extractActivePageSpeechText();
      if (text) speak(text);
    }, 350);
    return () => clearTimeout(timer);
  }, [location.pathname, autoNarratePages, speak]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  const handleReadPage = () => {
    if (isSpeaking) {
      stopVoice();
      return;
    }
    const text = extractActivePageSpeechText() || document.title;
    speak(text);
  };

  const executeVoiceCommand = (rawText: string) => {
    const cmd = rawText.toLowerCase().trim();
    setTranscript(rawText);

    if (/(telugu|తెలుగు)/i.test(cmd)) {
      setLanguage('te');
      speak('తెలుగు భాష ఎంచుకోబడింది');
      return;
    }
    if (/(hindi|हिन्दी|हिंदी)/i.test(cmd)) {
      setLanguage('hi');
      speak('हिन्दी भाषा चुनी गई है');
      return;
    }
    if (/(tamil|தமிழ்)/i.test(cmd)) {
      setLanguage('ta');
      speak('தமிழ் மொழி தேர்ந்தெடுக்கப்பட்டது');
      return;
    }
    if (/(english|ஆங்கிலம்|ఇంగ్లీష్|अंग्रेज़ी)/i.test(cmd)) {
      setLanguage('en');
      speak('English language selected');
      return;
    }
    if (/(stop|ఆపు|रोको|நிறுத்து)/i.test(cmd)) {
      stopVoice();
      return;
    }
    if (/(guide|help|tour|onboarding|గైడ్|गाइड|வழிகாட்டி)/i.test(cmd)) {
      openOnboarding();
      return;
    }
    if (/(login|sign in|సైన్ ఇన్|लॉगिन|உள்நுழை)/i.test(cmd)) {
      navigate('/login');
      return;
    }
    if (/(register|sign up|ఖాతా|रजिस्टर|பதிவு)/i.test(cmd)) {
      navigate('/register');
      return;
    }
    if (/(join|attend|exam|పరీక్ష|परीक्षा|தேர்வு)/i.test(cmd) && !isLiveExamRoute) {
      navigate('/exam/join');
      return;
    }
    if (/(result|score|ఫలితాలు|परिणाम|மதிப்பெண்)/i.test(cmd)) {
      navigate('/student/results');
      return;
    }
    if (/(home|landing|హోమ్|होम|முகப்பு)/i.test(cmd) && !isLiveExamRoute) {
      navigate('/');
      return;
    }

    // Default: read page content aloud
    const pageText = extractActivePageSpeechText();
    if (pageText) speak(pageText);
  };

  const toggleVoiceCommand = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      setTranscript(t('voice.unsupportedMic'));
      speak(t('voice.unsupportedMic'));
      return;
    }

    try {
      const SpeechRec =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const rec = new SpeechRec();
      rec.lang = speechLocale;
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
        setTranscript(t('voice.listening'));
      };
      rec.onresult = (event: any) => {
        const spokenText = event.results?.[0]?.[0]?.transcript || '';
        if (spokenText) {
          executeVoiceCommand(spokenText);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  return (
    <div
      data-voice-assistant="true"
      className={`fixed z-40 max-w-[calc(100vw-24px)] ${
        isLiveExamRoute ? 'bottom-3 left-3' : 'bottom-4 right-4'
      }`}
    >
      {!isOpen ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleReadPage}
            aria-label={isSpeaking ? t('voice.stop') : t('voice.readPage')}
            title={isSpeaking ? t('voice.stop') : t('voice.readPage')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full shadow-lg border text-xs font-bold transition-all ${
              isSpeaking
                ? 'bg-rose-600 text-white border-rose-500 animate-pulse'
                : 'bg-white text-midnight-900 border-pearl-300 hover:bg-pearl-50'
            }`}
          >
            {isSpeaking ? (
              <VolumeX className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-indigo-brand shrink-0" />
            )}
            <span>{isSpeaking ? t('voice.stop') : t('voice.assistant')}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label={t('voice.micCommand')}
            title={t('voice.micCommand')}
            className="p-2 rounded-full bg-white text-midnight-900 border border-pearl-300 shadow-lg hover:bg-pearl-50 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-brand" />
          </button>
        </div>
      ) : (
        <div className="w-72 max-w-[calc(100vw-24px)] rounded-2xl bg-midnight-950 text-white border border-indigo-500/50 shadow-2xl p-3 space-y-2.5 animate-fadeIn">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Radio
                className={`w-4 h-4 shrink-0 ${
                  isSpeaking || isListening ? 'text-emerald-400 animate-pulse' : 'text-indigo-glow'
                }`}
              />
              <span className="text-xs font-extrabold tracking-tight truncate">
                {t('voice.assistant')} ({language.toUpperCase()})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close AI Voice Panel"
              className="p-1 rounded-lg text-pearl-300 hover:text-white hover:bg-midnight-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleReadPage}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                isSpeaking
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-indigo-brand text-white hover:bg-indigo-600'
              }`}
            >
              {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="truncate">{isSpeaking ? t('voice.stop') : t('voice.readPage')}</span>
            </button>

            <button
              type="button"
              onClick={toggleVoiceCommand}
              disabled={isLiveExamRoute}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors border ${
                isListening
                  ? 'bg-emerald-600 text-white border-emerald-400 animate-pulse'
                  : 'bg-midnight-900 text-pearl-100 border-midnight-700 hover:bg-midnight-800 disabled:opacity-50'
              }`}
            >
              {isListening ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span className="truncate">
                {isListening ? t('voice.listening') : t('voice.micCommand')}
              </span>
            </button>
          </div>

          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-midnight-900 border border-midnight-800 cursor-pointer">
            <span className="text-[11px] font-semibold text-pearl-200">{t('voice.autoNarrate')}</span>
            <input
              type="checkbox"
              checked={autoNarratePages}
              onChange={(e) => setAutoNarratePages(e.target.checked)}
              className="rounded border-pearl-300 text-indigo-500 focus:ring-indigo-500"
            />
          </label>

          {transcript && (
            <p className="text-[10px] text-indigo-200 bg-midnight-900/90 border border-indigo-500/30 rounded-lg px-2 py-1 truncate">
              “{transcript}”
            </p>
          )}
        </div>
      )}
    </div>
  );
};

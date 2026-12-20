import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { CodeEditor } from '../../components/programming/CodeEditor';
import { ProblemStatementPanel } from '../../components/programming/ProblemStatementPanel';
import { ExecutionConsole } from '../../components/programming/ExecutionConsole';
import { ProgrammingLanguage } from '../../types';
import { useAIProctor } from '../../hooks/useAIProctor';
import { playProctorWarningSound } from '../../utils/audioAlert';
import { AIProctorHUD } from '../../components/proctor/AIProctorHUD';
import { MalpracticeModal } from '../../components/proctor/MalpracticeModal';
import { SocraticVivaModal } from '../../components/exam/SocraticVivaModal';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  Send,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  Code2,
  Grid,
  X,
  FileCode,
  Lock,
  Wifi,
  WifiOff,
  Bot,
  Bug,
  Sparkles,
  Brain,
  Lightbulb,
  Volume2,
} from 'lucide-react';

export const StudentExamLive: React.FC = () => {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { t, speak, autoSpeak } = useLanguage();

  const [session, setSession] = useState<any>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [reviews, setReviews] = useState<Record<string, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [isAutosaving, setIsAutosaving] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string>('Saved');
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [exitPassword, setExitPassword] = useState('');
  const [tamperWarning, setTamperWarning] = useState<string | null>(null);
  const [isPaletteDrawerOpen, setIsPaletteDrawerOpen] = useState(false);

  // Programming specific state
  const [selectedLanguage, setSelectedLanguage] = useState<Record<string, ProgrammingLanguage>>({});
  const [codeDrafts, setCodeDrafts] = useState<Record<string, Record<string, string>>>({});
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});
  const [runResultsMap, setRunResultsMap] = useState<Record<string, any>>({});
  const [submissionResultsMap, setSubmissionResultsMap] = useState<Record<string, any>>({});
  const [submissionsHistory, setSubmissionsHistory] = useState<Record<string, any[]>>({});
  const [lastActionMap, setLastActionMap] = useState<Record<string, 'run' | 'submit' | null>>({});
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);
  const [isDraftSaving, setIsDraftSaving] = useState(false);
  const [lastDraftSavedTime, setLastDraftSavedTime] = useState<string>('Draft saved');
  const [mobileTab, setMobileTab] = useState<'problem' | 'code' | 'console'>('code');

  // Next-Gen Feature States
  const [isVivaModalOpen, setIsVivaModalOpen] = useState(false);
  const [lastKeystrokeSent, setLastKeystrokeSent] = useState<number>(Date.now());
  const [mutationResultsMap, setMutationResultsMap] = useState<Record<string, any>>({});

  const [draftSaveTimeoutRef] = [useRef<any>(null)];

  // Feature 2: Anti-Cheating Dynamic Screen Watermarking state
  const [watermarkTime, setWatermarkTime] = useState<string>(() => new Date().toLocaleTimeString());

  // Feature 3: Offline Resilience & Wi-Fi Drop Auto-Sync state
  const [isOffline, setIsOffline] = useState<boolean>(() => !navigator.onLine);
  const [offlineQueue, setOfflineQueue] = useState<any[]>(() => {
    const aId = sessionStorage.getItem('evaltech_attempt_id');
    if (!aId) return [];
    try {
      const stored = localStorage.getItem(`evaltech_offline_queue_${aId}`);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);
  const [isSyncingOfflineQueue, setIsSyncingOfflineQueue] = useState<boolean>(false);

  // Feature 4: Question Statement Copy & Right-Click prevention alert
  const [copyAlert, setCopyAlert] = useState<string | null>(null);

  // Fullscreen Monitoring state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const wasFullscreenRef = useRef<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  // Direct Proctor Alert targeted to this specific student
  const [directProctorAlert, setDirectProctorAlert] = useState<{
    id: string;
    message: string;
    senderName: string;
    sentAt: string;
  } | null>(null);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());

  const attemptId = sessionStorage.getItem('evaltech_attempt_id');
  const submissionToken = sessionStorage.getItem('evaltech_submission_token');

  const handleAutoSubmit = useCallback(
    async (reason?: string) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      try {
        const res = await api.post(`/attempts/${attemptId}/submit`, {
          submissionToken,
          isAutoSubmit: true,
          isMalpracticeSubmission: Boolean(
            reason?.includes('Malpractice') || reason?.includes('warning') || reason?.includes('strike')
          ),
          reason: reason || 'time_expired',
        });
        sessionStorage.setItem('evaltech_submission_result', JSON.stringify(res.data?.data));
        navigate(`/exam/${code}/submitted`);
      } catch {
        navigate(`/exam/${code}/submitted`);
      }
    },
    [attemptId, submissionToken, code, navigate, isSubmitting]
  );

  // AI Face & Voice Proctor Hook
  const isProctoringEnabled = Boolean(
    session &&
    (session.exam?.enableFaceDetection || session.exam?.enableVoiceDetection)
  );

  const {
    videoRef,
    bindVideoElement,
    isReady: isProctorReady,
    hasPermissions: hasProctorPermissions,
    permissionError: proctorPermissionError,
    faceStatus,
    voiceStatus,
    faceCount,
    audioLevel,
    motionLevel,
    faceCenter,
    warningCount: proctorWarningCount,
    maxStrikes,
    activeWarning,
    isSubmittingTerminated,
    dismissWarning,
    triggerManualViolation,
    startProctoring,
  } = useAIProctor({
    attemptId,
    submissionToken,
    enabled: isProctoringEnabled,
    maxStrikes: 5,
    onAutoSubmit: handleAutoSubmit,
  });

  // Load active session from sessionStorage or restore from server
  useEffect(() => {
    const cached = sessionStorage.getItem('evaltech_exam_session');
    if (!cached || !attemptId || !submissionToken) {
      navigate(`/exam/${code || 'join'}`);
      return;
    }

    try {
      const parsed = JSON.parse(cached);
      setSession(parsed);
      setAnswers(parsed.savedAnswers || {});
      setReviews(parsed.reviewStatus || {});

      // Initialize programming drafts and starter templates
      const initialLanguages: Record<string, ProgrammingLanguage> = {};
      const initialCodes: Record<string, Record<string, string>> = {};

      (parsed.questions || []).forEach((q: any) => {
        if ((q.type === 'programming' || q.type === 'debugging') && q.programmingDetails) {
          const supported = (q.programmingDetails.supportedLanguages || [
            'python',
            'java',
            'cpp',
            'c',
          ]) as ProgrammingLanguage[];
          const serverDraft = parsed.programmingDrafts?.[q.id];
          const defaultLang = (serverDraft?.language as ProgrammingLanguage) || supported[0] || 'python';
          initialLanguages[q.id] = defaultLang;

          initialCodes[q.id] = {};
          supported.forEach((l: string) => {
            initialCodes[q.id][l] = q.programmingDetails.starterCode?.[l] || '';
          });

          if (serverDraft && serverDraft.sourceCode) {
            initialCodes[q.id][serverDraft.language] = serverDraft.sourceCode;
          }
        }
      });

      setSelectedLanguage(initialLanguages);
      setCodeDrafts(initialCodes);

      // Calculate initial remaining seconds based on server expiresAt
      const expiresAt = new Date(parsed.expiresAt).getTime();
      const diffSecs = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      setRemainingSeconds(diffSecs);
    } catch {
      navigate(`/exam/${code || 'join'}`);
    }
  }, [code, navigate, attemptId, submissionToken]);

  // Load previous scored code submissions for this attempt
  useEffect(() => {
    if (!attemptId) return;

    api
      .get(`/code-executions/attempts/${attemptId}/submissions`)
      .then((res) => {
        const subs = res.data?.data || [];
        const grouped: Record<string, any[]> = {};
        subs.forEach((s: any) => {
          const qId = s.questionId?.toString() || s.questionId;
          if (!grouped[qId]) grouped[qId] = [];
          grouped[qId].push(s);
        });
        setSubmissionsHistory(grouped);

        // Mark answered questions
        setAnswers((prev) => {
          const updated = { ...prev };
          Object.keys(grouped).forEach((qId) => {
            if (grouped[qId].length > 0) {
              updated[qId] = {
                submitted: true,
                verdict: grouped[qId][0].verdict,
                marksObtained: grouped[qId][0].marksObtained,
              };
            }
          });
          return updated;
        });
      })
      .catch(() => {});
  }, [attemptId]);

  // Synchronized Countdown Timer
  useEffect(() => {
    if (remainingSeconds <= 0 && session) return;

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [remainingSeconds, session]);

  // Anti-tamper window blur / visibility tracker
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && attemptId && submissionToken) {
        setTamperWarning('Warning: Tab switch or window minimization detected and logged.');
        triggerManualViolation(
          'tab_switch',
          'Tab Switch / Window Unfocused',
          'Candidate navigated away from the examination window. Window focus lost.'
        );
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [attemptId, submissionToken, triggerManualViolation]);

  // Fullscreen Monitoring tracker
  const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignored if browser denies without direct user gesture
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      const currentlyFs = Boolean(document.fullscreenElement);
      setIsFullscreen(currentlyFs);

      if (currentlyFs) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current && attemptId && submissionToken) {
        setTamperWarning('Warning: Fullscreen mode exited. Please return to fullscreen immediately.');
        triggerManualViolation(
          'fullscreen_exit',
          'Fullscreen Mode Exited',
          'Candidate exited fullscreen examination mode during active session.'
        );
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [attemptId, submissionToken, triggerManualViolation]);

  // Dynamic screen watermark time refresher (every 30 seconds)
  useEffect(() => {
    const wmInterval = setInterval(() => {
      setWatermarkTime(new Date().toLocaleTimeString());
    }, 30000);
    return () => clearInterval(wmInterval);
  }, []);

  // Periodic 30-second backup auto-save heartbeat (in addition to instant/debounced saves)
  useEffect(() => {
    if (!attemptId || !submissionToken || !session) return;

    const autoSaveInterval = setInterval(() => {
      if (!navigator.onLine) return;

      if (offlineQueue.length > 0) {
        flushOfflineQueue();
        return;
      }

      const currentQ = session.questions?.[currentIndex];
      if (!currentQ) return;

      if (currentQ.type === 'programming' || currentQ.type === 'debugging') {
        const lang = selectedLanguage[currentQ.id] || 'python';
        const code = codeDrafts[currentQ.id]?.[lang];
        if (code !== undefined) {
          api
            .post(`/code-executions/attempts/${attemptId}/draft-code`, {
              submissionToken,
              questionId: currentQ.id,
              language: lang,
              sourceCode: code,
            })
            .then(() => {
              setLastDraftSavedTime(
                new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
              );
            })
            .catch(() => {});
        }
      } else if (answers[currentQ.id] !== undefined) {
        persistAnswer(currentQ.id, answers[currentQ.id], Boolean(reviews[currentQ.id]));
      }
    }, 30000);

    return () => clearInterval(autoSaveInterval);
  }, [attemptId, submissionToken, session, currentIndex, answers, reviews, codeDrafts, selectedLanguage, offlineQueue.length]);

  // Poll for direct Proctor Alerts addressed specifically to this student's attempt
  useEffect(() => {
    if (!attemptId || !submissionToken || !session || isSubmitting) return;

    const fetchDirectAlerts = async () => {
      try {
        const res = await api.get(
          `/attempts/${attemptId}/alerts?submissionToken=${encodeURIComponent(submissionToken)}`
        );
        const alerts = res.data?.data || [];
        const nextAlert = alerts.find((a: any) => a?.id && !seenAlertIdsRef.current.has(a.id));
        if (nextAlert) {
          seenAlertIdsRef.current.add(nextAlert.id);
          setDirectProctorAlert(nextAlert);
          playProctorWarningSound(2);
          if (autoSpeak) {
            speak(`${t('exam.directAlertTitle')}. ${nextAlert.message}`);
          }
        }
      } catch {
        // Ignore transient polling failures
      }
    };

    fetchDirectAlerts();
    const alertPoll = setInterval(fetchDirectAlerts, 5000);
    return () => clearInterval(alertPoll);
  }, [attemptId, submissionToken, session, isSubmitting, autoSpeak, speak, t]);

  const handleAcknowledgeDirectAlert = async () => {
    const alertToAck = directProctorAlert;
    setDirectProctorAlert(null);
    if (!alertToAck || !attemptId || !submissionToken) return;
    try {
      await api.post(`/attempts/${attemptId}/alerts/${alertToAck.id}/ack`, {
        submissionToken,
      });
    } catch {
      // Already hidden locally
    }
  };

  // Report SEB client environment telemetry on mount
  useEffect(() => {
    if (attemptId && submissionToken) {
      const isSEB =
        /SEB/i.test(navigator.userAgent) ||
        /SafeExamBrowser/i.test(navigator.userAgent) ||
        Boolean((window as any).isSafeExamBrowser);

      if (isSEB) {
        api
          .post(`/attempts/${attemptId}/event`, {
            submissionToken,
            event: 'seb_detected',
            isSEB: true,
            details: 'Safe Exam Browser client verified on live interface mount',
          })
          .catch(() => {});
      }
    }
  }, [attemptId, submissionToken]);

  // Offline resilience & localStorage queue management
  const saveOfflineQueue = (newQueue: any[]) => {
    setOfflineQueue(newQueue);
    if (attemptId) {
      try {
        localStorage.setItem(`evaltech_offline_queue_${attemptId}`, JSON.stringify(newQueue));
      } catch (e) {
        console.error('Failed to save offline queue', e);
      }
    }
  };

  const pushToOfflineQueue = (item: any) => {
    setOfflineQueue((prev) => {
      const updated = [...prev, { ...item, timestamp: Date.now() }];
      if (attemptId) {
        try {
          localStorage.setItem(`evaltech_offline_queue_${attemptId}`, JSON.stringify(updated));
        } catch (e) {
          console.error('Failed to save offline queue', e);
        }
      }
      return updated;
    });
  };

  const flushOfflineQueue = async () => {
    if (!attemptId || !submissionToken || offlineQueue.length === 0 || isSyncingOfflineQueue) return;
    setIsSyncingOfflineQueue(true);

    try {
      const remaining: any[] = [];
      let syncedCount = 0;

      for (const item of offlineQueue) {
        try {
          if (item.type === 'answer') {
            await api.post(`/attempts/${attemptId}/answer`, {
              submissionToken,
              questionId: item.questionId,
              answerValue: item.answerValue,
              isMarkedForReview: item.isMarkedForReview,
            });
            syncedCount++;
          } else if (item.type === 'draft') {
            await api.post(`/code-executions/attempts/${attemptId}/draft-code`, {
              submissionToken,
              questionId: item.questionId,
              language: item.language,
              sourceCode: item.sourceCode,
            });
            syncedCount++;
          }
        } catch {
          remaining.push(item);
        }
      }

      saveOfflineQueue(remaining);

      if (syncedCount > 0) {
        setSyncStatusMsg(`✅ Auto-synced ${syncedCount} buffered offline change(s) to evaluation server!`);
        setTimeout(() => setSyncStatusMsg(null), 4000);
        setLastSavedTime(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
      }
    } catch (err) {
      console.error('Error during offline queue sync:', err);
    } finally {
      setIsSyncingOfflineQueue(false);
    }
  };

  // Online / Offline network event listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [attemptId, submissionToken, offlineQueue, isSyncingOfflineQueue]);

  // Prevent right-click / copying question text & log to proctor telemetry
  const handlePreventQuestionCopy = (e: React.SyntheticEvent | null, actionType: string) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    setCopyAlert('⚠️ Copying or right-clicking question content is disabled for academic integrity.');
    setTimeout(() => setCopyAlert(null), 4000);

    if (attemptId && submissionToken) {
      api
        .post(`/attempts/${attemptId}/event`, {
          submissionToken,
          event: 'question_copy_attempt',
          details: `Question copy/contextmenu prevented (${actionType})`,
        })
        .catch(() => {});
    }
  };

  // Autosave single answer for objective / subjective questions (with offline buffer)
  const persistAnswer = async (questionId: string, val: any, isMarked: boolean) => {
    if (!attemptId || !submissionToken) return;

    if (!navigator.onLine) {
      pushToOfflineQueue({
        type: 'answer',
        questionId,
        answerValue: val,
        isMarkedForReview: isMarked,
      });
      setLastSavedTime('Saved locally (Offline)');
      return;
    }

    setIsAutosaving(true);
    try {
      await api.post(`/attempts/${attemptId}/answer`, {
        submissionToken,
        questionId,
        answerValue: val,
        isMarkedForReview: isMarked,
      });
      setLastSavedTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    } catch (err: any) {
      console.warn('Network issue saving answer, queuing locally:', err);
      pushToOfflineQueue({
        type: 'answer',
        questionId,
        answerValue: val,
        isMarkedForReview: isMarked,
      });
      setLastSavedTime('Saved locally (Pending Sync)');
    } finally {
      setIsAutosaving(false);
    }
  };

  const handleSelectOption = (questionId: string, optionId: string) => {
    const updated = { ...answers, [questionId]: optionId };
    setAnswers(updated);
    persistAnswer(questionId, optionId, Boolean(reviews[questionId]));
  };

  const handleSelectMultipleOption = (questionId: string, optionId: string) => {
    const current = (answers[questionId] as string[]) || [];
    const updatedList = current.includes(optionId)
      ? current.filter((id) => id !== optionId)
      : [...current, optionId];

    const updated = { ...answers, [questionId]: updatedList };
    setAnswers(updated);
    persistAnswer(questionId, updatedList, Boolean(reviews[questionId]));
  };

  const handleTextAnswerChange = (questionId: string, text: string) => {
    const updated = { ...answers, [questionId]: text };
    setAnswers(updated);
    persistAnswer(questionId, text, Boolean(reviews[questionId]));
  };

  const toggleReview = (questionId: string) => {
    const nextVal = !reviews[questionId];
    const updated = { ...reviews, [questionId]: nextVal };
    setReviews(updated);
    persistAnswer(questionId, answers[questionId], nextVal);
  };

  // Programming & Debugging: Code Editor change handler with debounced autosave
  const handleCodeChange = (newCode: string) => {
    const currentQ = session?.questions?.[currentIndex];
    if (!currentQ || (currentQ.type !== 'programming' && currentQ.type !== 'debugging')) return;
    const qId = currentQ.id;
    const lang = selectedLanguage[qId] || 'python';

    // Keystroke Telemetry for Thought Playback
    if (session?.exam?.enableThoughtPlayback && attemptId) {
      const now = Date.now();
      if (now - lastKeystrokeSent > 15000) {
        setLastKeystrokeSent(now);
        const prevLen = codeDrafts[qId]?.[lang]?.length || 0;
        const delta = Math.abs(newCode.length - prevLen);
        const pasteDetected = delta > 50;
        api
          .post(`/ai-advanced/attempts/${attemptId}/keystroke-snapshot`, {
            questionId: qId,
            sourceLength: newCode.length,
            wpm: 55,
            pasteDetected,
            codeSnippet: newCode.slice(0, 2000),
          })
          .catch(() => {});
      }
    }

    setCodeDrafts((prev) => ({
      ...prev,
      [qId]: {
        ...(prev[qId] || {}),
        [lang]: newCode,
      },
    }));

    if (!attemptId || !submissionToken) return;

    if (!navigator.onLine) {
      pushToOfflineQueue({
        type: 'draft',
        questionId: qId,
        language: lang,
        sourceCode: newCode,
      });
      setLastDraftSavedTime('Saved locally (Offline)');
      setIsDraftSaving(false);
      return;
    }

    if (draftSaveTimeoutRef.current) {
      clearTimeout(draftSaveTimeoutRef.current);
    }

    setIsDraftSaving(true);
    draftSaveTimeoutRef.current = setTimeout(async () => {
      try {
        await api.post(`/code-executions/attempts/${attemptId}/draft-code`, {
          submissionToken,
          questionId: qId,
          language: lang,
          sourceCode: newCode,
        });
        setLastDraftSavedTime(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
      } catch (err) {
        console.warn('Network issue saving draft code, buffering locally:', err);
        pushToOfflineQueue({
          type: 'draft',
          questionId: qId,
          language: lang,
          sourceCode: newCode,
        });
        setLastDraftSavedTime('Saved locally (Pending Sync)');
      } finally {
        setIsDraftSaving(false);
      }
    }, 1200);
  };

  const handleLanguageChange = (newLang: ProgrammingLanguage) => {
    const currentQ = session?.questions?.[currentIndex];
    if (!currentQ || currentQ.type !== 'programming') return;
    const qId = currentQ.id;

    setSelectedLanguage((prev) => ({ ...prev, [qId]: newLang }));

    // If no draft exists for this language yet, initialize with default starter code
    if (!codeDrafts[qId]?.[newLang]) {
      const defaultStarter = currentQ.programmingDetails?.starterCode?.[newLang] || '';
      setCodeDrafts((prev) => ({
        ...prev,
        [qId]: {
          ...(prev[qId] || {}),
          [newLang]: defaultStarter,
        },
      }));
    }
  };

  // Practice "Run Code"
  const handleRunCode = async () => {
    const currentQ = session?.questions?.[currentIndex];
    if (!currentQ || (currentQ.type !== 'programming' && currentQ.type !== 'debugging')) return;
    if (isRunningCode || isSubmittingCode) return;

    const qId = currentQ.id;
    const lang = selectedLanguage[qId] || 'python';
    const code = codeDrafts[qId]?.[lang] || '';
    const customIn = customInputs[qId] || '';

    setIsRunningCode(true);
    try {
      const res = await api.post('/code-executions/run', {
        attemptId,
        submissionToken,
        questionId: qId,
        language: lang,
        sourceCode: code,
        customInput: customIn,
      });

      const runData = res.data?.data;
      setRunResultsMap((prev) => ({ ...prev, [qId]: runData }));
      setLastActionMap((prev) => ({ ...prev, [qId]: 'run' }));
      setMobileTab('console');

      // Feature 4: Real-time Adversarial Mutation Stress Test
      if (session?.exam?.enableMutationTesting && code.trim().length > 30) {
        api
          .post('/ai-advanced/mutation-test', {
            problemTitle: currentQ.programmingDetails?.title || currentQ.title || 'Challenge',
            problemStatement:
              currentQ.programmingDetails?.problemStatement ||
              currentQ.text ||
              currentQ.programmingDetails?.title ||
              'Programming Challenge',
            studentCode: code,
            language: lang,
          })
          .then((mRes) => {
            const mut = mRes.data?.data;
            if (mut) {
              setMutationResultsMap((prev) => ({ ...prev, [qId]: mut }));
            }
          })
          .catch(() => {});
      }
    } catch (err: any) {
      alert(err.message || 'Run code failed');
    } finally {
      setIsRunningCode(false);
    }
  };

  // Scored "Submit Solution"
  const handleSubmitSolution = async () => {
    const currentQ = session?.questions?.[currentIndex];
    if (!currentQ || (currentQ.type !== 'programming' && currentQ.type !== 'debugging')) return;
    if (isRunningCode || isSubmittingCode) return;

    const qId = currentQ.id;
    const lang = selectedLanguage[qId] || 'python';
    const code = codeDrafts[qId]?.[lang] || '';

    if (!code.trim()) {
      alert('Source code cannot be empty.');
      return;
    }

    setIsSubmittingCode(true);
    try {
      const res = await api.post('/code-executions/submit', {
        attemptId,
        submissionToken,
        questionId: qId,
        language: lang,
        sourceCode: code,
      });

      const submissionData = res.data?.data;
      setSubmissionResultsMap((prev) => ({ ...prev, [qId]: submissionData }));
      setLastActionMap((prev) => ({ ...prev, [qId]: 'submit' }));

      // Add to submission history
      setSubmissionsHistory((prev) => ({
        ...prev,
        [qId]: [submissionData, ...(prev[qId] || [])],
      }));

      // Mark this question as answered in the palette
      setAnswers((prev) => ({
        ...prev,
        [qId]: {
          submitted: true,
          verdict: submissionData?.verdict,
          marksObtained: submissionData?.marksObtained,
        },
      }));

      setMobileTab('console');
    } catch (err: any) {
      alert(err.message || 'Submit solution failed');
    } finally {
      setIsSubmittingCode(false);
    }
  };

  const handleInitiateSubmit = () => {
    setIsSubmitModalOpen(false);

    // Check if AI Socratic Viva is enabled and candidate wrote code
    if (session?.exam?.enableSocraticViva) {
      const codingQ = session.questions?.find(
        (q: any) =>
          (q.type === 'programming' || q.type === 'debugging') &&
          codeDrafts[q.id]
      );
      if (codingQ) {
        const activeLang = selectedLanguage[codingQ.id] || 'python';
        const activeCode =
          codeDrafts[codingQ.id]?.[activeLang] ||
          Object.values(codeDrafts[codingQ.id] || {}).find((c) => Boolean(c && c.trim())) ||
          '';
        if (activeCode.trim().length > 0) {
          setIsVivaModalOpen(true);
          return;
        }
      }
    }

    handleFinalSubmit();
  };

  const handleFinalSubmit = async () => {
    setIsSubmitting(true);
    try {
      const res = await api.post(`/attempts/${attemptId}/submit`, {
        submissionToken,
        exitPassword: session?.exam?.requireExitPassword ? exitPassword : undefined,
      });
      sessionStorage.setItem('evaltech_submission_result', JSON.stringify(res.data?.data));
      navigate(`/exam/${code}/submitted`);
    } catch (err: any) {
      alert(err.message || 'Failed to submit exam.');
      setIsSubmitting(false);
    }
  };

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-midnight-950">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-glow" />
      </div>
    );
  }

  const questions = session.questions || [];
  const currentQ = questions[currentIndex];
  if (!currentQ) return null;

  const currentAnswer = answers[currentQ.id];
  const isCurrentMarked = Boolean(reviews[currentQ.id]);
  const isProgrammingQ = currentQ.type === 'programming';

  // Current programming values
  const currentLang = selectedLanguage[currentQ.id] || 'python';
  const currentSourceCode =
    codeDrafts[currentQ.id]?.[currentLang] !== undefined
      ? codeDrafts[currentQ.id][currentLang]
      : currentQ.programmingDetails?.starterCode?.[currentLang] || '';
  const currentCustomInput = customInputs[currentQ.id] || '';
  const currentRunResults = runResultsMap[currentQ.id];
  const currentSubmitResults = submissionResultsMap[currentQ.id];
  const currentSubmissions = submissionsHistory[currentQ.id] || [];
  const currentLastAction = lastActionMap[currentQ.id] || null;

  // Formatter for timer: MM:SS
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const timeFormatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isUrgent = remainingSeconds <= 300; // < 5 mins

  // Count answered questions
  const answeredCount = Object.keys(answers).filter((k) => {
    const a = answers[k];
    if (a === null || a === undefined) return false;
    if (typeof a === 'object' && a.submitted !== undefined) return a.submitted;
    return Array.isArray(a) ? a.length > 0 : String(a).trim() !== '';
  }).length;

  const primaryCodingQ = session?.questions?.find(
    (q: any) =>
      (q.type === 'programming' || q.type === 'debugging') &&
      codeDrafts[q.id]
  );
  const vivaCode = primaryCodingQ
    ? (selectedLanguage[primaryCodingQ.id]
        ? codeDrafts[primaryCodingQ.id]?.[selectedLanguage[primaryCodingQ.id]]
        : Object.values(codeDrafts[primaryCodingQ.id] || {})[0]) || ''
    : '';
  const vivaLang = primaryCodingQ
    ? selectedLanguage[primaryCodingQ.id] || 'python'
    : 'python';

  return (
    <div className="relative min-h-screen bg-pearl-50 dark:bg-midnight-950 text-midnight-900 dark:text-pearl-100 flex flex-col selection:bg-indigo-brand selection:text-white">
      {/* 🪪 Anti-Cheating Dynamic Screen Watermarking Overlay */}
      <div
        className="pointer-events-none select-none fixed inset-0 z-30 overflow-hidden flex flex-wrap items-center justify-around gap-x-20 gap-y-16 p-8 opacity-[0.055] transition-none"
        aria-hidden="true"
      >
        {Array.from({ length: 32 }).map((_, i) => (
          <div
            key={i}
            className="font-mono text-xs sm:text-sm font-black tracking-widest text-midnight-950 dark:text-pearl-100 uppercase -rotate-[28deg] whitespace-nowrap"
          >
            {session.student?.name || 'STUDENT'} • {session.student?.rollNo || session.student?.email || 'EVALTECH'} • {session.exam?.examCode || code} • {watermarkTime}
          </div>
        ))}
      </div>

      {/* Fullscreen Enforcement Banner */}
      {!isFullscreen && (
        <div className="bg-indigo-950 text-white px-3 sm:px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shadow-md z-50 border-b border-indigo-700">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-[11px] sm:text-xs">
              {t('exam.fullscreenBanner')}
            </span>
          </div>
          <button
            type="button"
            onClick={enterFullscreen}
            className="px-3 py-1 bg-indigo-brand hover:bg-indigo-600 text-white rounded text-[11px] font-bold transition-colors shrink-0"
          >
            {t('exam.enterFullscreen')}
          </button>
        </div>
      )}

      {/* Offline Wi-Fi Drop Alert Banner */}
      {isOffline && (
        <div className="bg-amber-500 text-midnight-950 font-bold px-3 sm:px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 shadow-md z-50 sticky top-0">
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-4 h-4 text-midnight-950 animate-bounce shrink-0" />
            <span className="text-[11px] sm:text-xs">
              {t('exam.offlineBanner')}
              {offlineQueue.length > 0 && ` (${offlineQueue.length})`}
            </span>
          </div>
          <button
            type="button"
            onClick={flushOfflineQueue}
            disabled={isSyncingOfflineQueue}
            className="px-2.5 py-1 bg-midnight-950 text-white rounded text-[11px] font-bold hover:bg-midnight-900 transition-colors shrink-0"
          >
            {isSyncingOfflineQueue ? '...' : t('exam.retrySync')}
          </button>
        </div>
      )}

      {/* Auto-Sync Success Banner */}
      {syncStatusMsg && (
        <div className="bg-emerald-600 text-white font-bold px-4 py-1.5 text-xs flex items-center justify-center gap-2 shadow-sm z-50 sticky top-0">
          <CheckCircle2 className="w-4 h-4" />
          <span>{syncStatusMsg}</span>
        </div>
      )}

      {/* Academic Integrity Copy Prevention Toast */}
      {copyAlert && (
        <div className="bg-rose-600 text-white font-bold px-4 py-2 text-xs flex items-center justify-center gap-2 shadow-lg z-50 sticky top-0 animate-fadeIn">
          <ShieldAlert className="w-4 h-4" />
          <span>{copyAlert}</span>
        </div>
      )}

      {/* Anti-tamper Warning Alert */}
      {tamperWarning && (
        <div className="bg-rose-600 text-white px-4 py-2 text-center text-xs font-bold flex items-center justify-center gap-2 animate-fadeIn z-50 sticky top-0">
          <ShieldAlert className="w-4 h-4" />
          <span>{tamperWarning}</span>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-indigo-50/95 via-white/95 to-violet-50/95 backdrop-blur-md text-midnight-900 border-b border-indigo-200/80 px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setIsPaletteDrawerOpen(true)}
            className="p-2 rounded-lg bg-pearl-100 hover:bg-pearl-200 border border-pearl-300 text-midnight-700 hover:text-midnight-950 transition-colors shrink-0"
            title="Open Question Palette"
          >
            <Grid className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold text-indigo-brand font-mono tracking-wider block truncate">
              {session.exam.examCode} • {session.student.name}
            </span>
            <h2 className="text-xs sm:text-sm font-extrabold text-midnight-950 truncate max-w-[160px] sm:max-w-md">
              {session.exam.title}
            </h2>
          </div>
        </div>

        {/* Quick Question Carousel Chips (Desktop) */}
        <div className="hidden md:flex items-center gap-1.5 overflow-x-auto max-w-md py-1">
          {questions.map((q: any, idx: number) => {
            const hasAns = Boolean(answers[q.id]);
            const isRev = Boolean(reviews[q.id]);
            const isCurr = idx === currentIndex;

            let badgeClass = 'bg-pearl-100 text-midnight-700 border-pearl-300';
            if (hasAns) badgeClass = 'bg-emerald-600 text-white border-emerald-500';
            if (isRev) badgeClass = 'bg-purple-600 text-white border-purple-500';
            if (isCurr) badgeClass += ' ring-2 ring-indigo-brand ring-offset-1 ring-offset-white font-bold';

            return (
              <button
                key={q.id}
                onClick={() => setCurrentIndex(idx)}
                className={`w-7 h-7 rounded-lg border text-xs font-mono flex items-center justify-center shrink-0 transition-all ${badgeClass}`}
                title={`Q${idx + 1} (${q.type})`}
              >
                {q.type === 'programming' ? <Code2 className="w-3.5 h-3.5" /> : idx + 1}
              </button>
            );
          })}
        </div>

        {/* Timer & Finish Exam CTAs */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <LanguageSwitcher compact showGuideButton={false} />
          <div
            className={`px-2 sm:px-3 py-1.5 rounded-lg border font-mono text-xs sm:text-sm font-extrabold flex items-center gap-1.5 sm:gap-2 ${
              isUrgent
                ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                : 'bg-pearl-100 border-pearl-300 text-midnight-950'
            }`}
          >
            <Clock className={`w-3.5 h-3.5 ${isUrgent ? 'text-rose-600' : 'text-indigo-brand'}`} />
            <span>{timeFormatted}</span>
          </div>

          <Button
            variant="electric"
            size="sm"
            onClick={() => setIsSubmitModalOpen(true)}
            rightIcon={<Send className="w-3.5 h-3.5" />}
            className="text-xs px-2 sm:px-3"
          >
            <span className="hidden sm:inline">{t('exam.finishExam')}</span>
            <span className="sm:hidden">{t('exam.submitNow')}</span>
          </Button>
        </div>
      </header>

      {/* Main Examination Workspace */}
      {isProgrammingQ ? (
        /* PROGRAMMING QUESTION IDE LAYOUT */
        <div className="flex-1 flex flex-col h-[calc(100vh-61px)] overflow-hidden">
          {/* Subheader Toolbar with Question Switcher and Review Mark */}
          <div className="bg-midnight-900 border-b border-midnight-800 px-3 sm:px-4 py-2 flex items-center justify-between text-xs font-mono text-pearl-300">
            <div className="flex items-center gap-2 sm:gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0}
                className="py-1 px-2 sm:px-2.5 h-7 text-xs bg-midnight-950 border-midnight-700 text-pearl-200"
                leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
              >
                <span className="hidden sm:inline">Prev</span>
              </Button>

              <span className="font-bold text-white text-[11px] sm:text-xs">
                Q{currentIndex + 1}/{questions.length} <span className="hidden sm:inline">(Programming)</span>
              </span>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentIndex(Math.min(questions.length - 1, currentIndex + 1))}
                disabled={currentIndex === questions.length - 1}
                className="py-1 px-2 sm:px-2.5 h-7 text-xs bg-midnight-950 border-midnight-700 text-pearl-200"
                rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
              >
                <span className="hidden sm:inline">Next</span>
              </Button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => toggleReview(currentQ.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold transition-colors ${
                  isCurrentMarked
                    ? 'bg-purple-900/60 text-purple-300 border border-purple-500'
                    : 'bg-midnight-950 text-pearl-400 hover:text-white border border-midnight-800'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isCurrentMarked ? 'fill-current' : ''}`} />
                <span className="hidden sm:inline">{isCurrentMarked ? 'Marked for Review' : 'Mark for Review'}</span>
                <span className="sm:hidden">{isCurrentMarked ? 'Marked' : 'Review'}</span>
              </button>
            </div>
          </div>

          {/* Mobile View Tab Switcher for Programming Workspace */}
          <div className="flex lg:hidden items-center border-b border-midnight-800 bg-midnight-950 px-3 py-1.5 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileTab('problem')}
              className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                mobileTab === 'problem'
                  ? 'bg-indigo-brand text-white shadow-subtle'
                  : 'bg-midnight-900 text-pearl-400 hover:text-white border border-midnight-800'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Problem</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('code')}
              className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                mobileTab === 'code'
                  ? 'bg-indigo-brand text-white shadow-subtle'
                  : 'bg-midnight-900 text-pearl-400 hover:text-white border border-midnight-800'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Editor</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('console')}
              className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                mobileTab === 'console'
                  ? 'bg-indigo-brand text-white shadow-subtle'
                  : 'bg-midnight-900 text-pearl-400 hover:text-white border border-midnight-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Console</span>
            </button>
          </div>

          {/* Desktop Dual-Pane / Mobile Tabs */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-0 overflow-hidden">
            {/* Left Pane: Problem Statement (5 cols on lg) */}
            <div
              className={`lg:col-span-5 h-full p-3 overflow-hidden border-r border-pearl-200 dark:border-midnight-800 ${
                mobileTab === 'problem' ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'
              }`}
            >
              <ProblemStatementPanel
                questionNumber={currentIndex + 1}
                totalQuestions={questions.length}
                marks={currentQ.marks}
                difficulty={currentQ.programmingDetails?.difficulty || 'medium'}
                title={currentQ.programmingDetails?.title || currentQ.title || currentQ.text}
                problemStatement={currentQ.programmingDetails?.problemStatement || currentQ.text}
                problemDescriptionMarkdown={currentQ.programmingDetails?.problemDescriptionMarkdown}
                inputFormat={currentQ.programmingDetails?.inputFormat}
                outputFormat={currentQ.programmingDetails?.outputFormat}
                constraints={currentQ.programmingDetails?.constraints}
                sampleTestCases={currentQ.programmingDetails?.sampleTestCases || []}
                sampleInput={currentQ.programmingDetails?.sampleInput}
                sampleExpectedOutput={currentQ.programmingDetails?.sampleExpectedOutput}
                sampleExplanation={currentQ.programmingDetails?.sampleExplanation}
                timeLimitSeconds={currentQ.programmingDetails?.timeLimitSeconds}
                memoryLimitMb={currentQ.programmingDetails?.memoryLimitMb}
                submissions={currentSubmissions}
                onCopyPrevented={(action) => handlePreventQuestionCopy(null, action)}
                isBugHunt={session.exam?.examType === 'bug_hunt' || Boolean(currentQ.programmingDetails?.isBugHunt) || currentQ.type === 'debugging'}
                incidentLogs={currentQ.programmingDetails?.incidentLogs}
                bugDescription={currentQ.programmingDetails?.bugDescription}
              />
            </div>

            {/* Right Pane: Code Editor + Execution Console (7 cols on lg) */}
            <div
              className={`lg:col-span-7 h-full flex flex-col p-3 gap-3 overflow-hidden bg-midnight-950 ${
                mobileTab !== 'problem' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div
                className={`flex-1 min-h-[260px] overflow-hidden ${
                  mobileTab === 'console' ? 'hidden sm:block' : 'block'
                }`}
              >
                <CodeEditor
                  language={currentLang}
                  onLanguageChange={handleLanguageChange}
                  sourceCode={currentSourceCode}
                  onChange={handleCodeChange}
                  starterCodeMap={currentQ.programmingDetails?.starterCode || {}}
                  isAutosaving={isDraftSaving}
                  lastSavedText={`Autosaved ${lastDraftSavedTime}`}
                  supportedLanguages={
                    currentQ.programmingDetails?.supportedLanguages || ['python', 'java', 'cpp', 'c']
                  }
                />
              </div>

              {/* Execution Console Dock */}
              <div className="shrink-0">
                <ExecutionConsole
                  onRunCode={handleRunCode}
                  onSubmitSolution={handleSubmitSolution}
                  isRunning={isRunningCode}
                  isSubmitting={isSubmittingCode}
                  customInput={currentCustomInput}
                  onCustomInputChange={(val) =>
                    setCustomInputs((prev) => ({ ...prev, [currentQ.id]: val }))
                  }
                  runResults={currentRunResults}
                  submissionResults={currentSubmitResults}
                  lastAction={currentLastAction}
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* STANDARD QUESTION LAYOUT (MCQ, Multiple Select, Fill Blank, Short/Long Answer) */
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Question Area (Left 3 cols) */}
          <div className="lg:col-span-3 space-y-4">
            <Card className="border-pearl-200 shadow-md">
              <CardContent className="pt-6 space-y-5">
                {/* Question Header */}
                <div className="flex items-center justify-between pb-3 border-b border-pearl-100">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-indigo-brand bg-indigo-50 px-2.5 py-1 rounded">
                      Question {currentIndex + 1} of {questions.length}
                    </span>
                    <span className="text-xs font-semibold text-midnight-600 uppercase">
                      {currentQ.type.replace('_', ' ')} • {currentQ.marks} Mark{currentQ.marks > 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const optsText = (currentQ.options || [])
                          .map((opt: any, idx: number) => `${idx + 1}. ${opt.text}`)
                          .join('. ');
                        speak(`${currentQ.text}. ${optsText}`);
                      }}
                      className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded bg-indigo-50 text-indigo-brand border border-indigo-200 hover:bg-indigo-100 transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{t('voice.speakQuestion')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleReview(currentQ.id)}
                      className={`flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded transition-colors ${
                        isCurrentMarked
                          ? 'bg-purple-100 text-indigo-brand border border-indigo-brand/40'
                          : 'bg-pearl-100 text-midnight-600 hover:bg-pearl-200'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isCurrentMarked ? 'fill-current' : ''}`} />
                      <span>{isCurrentMarked ? 'Marked for Review' : 'Mark for Review'}</span>
                    </button>
                  </div>
                </div>

                {/* Question Text with Anti-Cheating Copy Prevention */}
                <div
                  className="space-y-3 select-none"
                  onContextMenu={(e) => handlePreventQuestionCopy(e, 'right_click')}
                  onCopy={(e) => handlePreventQuestionCopy(e, 'copy')}
                >
                  <p className="text-base sm:text-lg font-bold text-midnight-950 leading-relaxed select-none">
                    {currentQ.text}
                  </p>

                  {currentQ.codeSnippet && (
                    <pre
                      className="p-4 rounded-xl bg-midnight-950 text-pearl-100 font-mono text-xs overflow-x-auto border border-midnight-800 select-none"
                      onContextMenu={(e) => handlePreventQuestionCopy(e, 'code_snippet_contextmenu')}
                      onCopy={(e) => handlePreventQuestionCopy(e, 'code_snippet_copy')}
                    >
                      <code>{currentQ.codeSnippet}</code>
                    </pre>
                  )}
                </div>

                {/* Options Section */}
                <div className="pt-2">
                  {/* Single Choice (MCQ or True/False) */}
                  {(currentQ.type === 'mcq' || currentQ.type === 'true_false') && (
                    <div className="space-y-2.5">
                      {currentQ.options?.map((opt: any) => {
                        const isSelected = currentAnswer === opt.id;
                        return (
                          <div
                            key={opt.id}
                            onClick={() => handleSelectOption(currentQ.id, opt.id)}
                            className={`p-3.5 rounded-xl border text-sm font-semibold flex items-center justify-between cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-indigo-50/80 border-indigo-brand text-indigo-brand shadow-subtle ring-1 ring-indigo-brand/20'
                                : 'bg-white border-pearl-200 text-midnight-800 hover:border-pearl-300'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'border-indigo-brand bg-indigo-brand text-white'
                                    : 'border-pearl-300'
                                }`}
                              >
                                {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                              </span>
                              <span>{opt.text}</span>
                            </div>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-indigo-brand" />}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Multiple Select */}
                  {currentQ.type === 'multiple_select' && (
                    <div className="space-y-2.5">
                      <p className="text-xs text-midnight-600 italic mb-2">
                        Select all options that apply (partial marks may be awarded):
                      </p>
                      {currentQ.options?.map((opt: any) => {
                        const isSelected = Array.isArray(currentAnswer) && currentAnswer.includes(opt.id);
                        return (
                          <div
                            key={opt.id}
                            onClick={() => handleSelectMultipleOption(currentQ.id, opt.id)}
                            className={`p-3.5 rounded-xl border text-sm font-semibold flex items-center justify-between cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-indigo-50/80 border-indigo-brand text-indigo-brand shadow-subtle'
                                : 'bg-white border-pearl-200 text-midnight-800 hover:border-pearl-300'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'border-indigo-brand bg-indigo-brand text-white'
                                    : 'border-pearl-300'
                                }`}
                              >
                                {isSelected && '✓'}
                              </span>
                              <span>{opt.text}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Fill in the Blanks / Short Answer */}
                  {(currentQ.type === 'fill_blank' ||
                    currentQ.type === 'short_answer' ||
                    currentQ.type === 'long_answer') && (
                    <div className="space-y-2">
                      <textarea
                        rows={currentQ.type === 'long_answer' ? 6 : 3}
                        className="w-full rounded-xl border border-pearl-300 p-3.5 text-sm text-midnight-900 focus:border-indigo-brand focus:outline-none"
                        placeholder="Type your answer response here..."
                        value={currentAnswer || ''}
                        onChange={(e) => handleTextAnswerChange(currentQ.id, e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* Navigation Controls */}
                <div className="flex items-center justify-between pt-6 border-t border-pearl-100">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<ChevronLeft className="w-4 h-4" />}
                    onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
                    disabled={currentIndex === 0}
                  >
                    Previous
                  </Button>

                  <div className="flex items-center gap-2 text-xs text-midnight-600 font-mono">
                    {isAutosaving ? (
                      <span className="flex items-center gap-1.5 text-indigo-brand">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-emerald-600 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Auto-saved ({lastSavedTime})
                      </span>
                    )}
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    rightIcon={<ChevronRight className="w-4 h-4" />}
                    onClick={() => setCurrentIndex(Math.min(questions.length - 1, currentIndex + 1))}
                    disabled={currentIndex === questions.length - 1}
                  >
                    Next
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Question Palette Sidebar (Right 1 col) */}
          <div className="space-y-4">
            <Card className="border-pearl-200">
              <CardContent className="pt-5 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-midnight-700">
                  Question Palette
                </h3>

                {/* Status Legend */}
                <div className="grid grid-cols-2 gap-2 text-[10px] font-semibold text-midnight-600 pb-2 border-b border-pearl-100">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Answered ({answeredCount})
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded bg-purple-500" /> Review
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded bg-pearl-200" /> Unanswered
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded border border-indigo-brand" /> Current
                  </div>
                </div>

                {/* Question Number Badges */}
                <div className="grid grid-cols-5 gap-2">
                  {questions.map((q: any, idx: number) => {
                    const hasAnswer =
                      answers[q.id] !== null &&
                      answers[q.id] !== undefined &&
                      (typeof answers[q.id] === 'object' && answers[q.id].submitted !== undefined
                        ? answers[q.id].submitted
                        : Array.isArray(answers[q.id])
                        ? answers[q.id].length > 0
                        : String(answers[q.id]).trim() !== '');
                    const isReview = reviews[q.id];
                    const isCurrent = idx === currentIndex;

                    let colorClass = 'bg-pearl-100 text-midnight-700 border-pearl-200';
                    if (hasAnswer) colorClass = 'bg-emerald-600 text-white border-emerald-600';
                    if (isReview) colorClass = 'bg-purple-600 text-white border-purple-600';
                    if (isCurrent) colorClass += ' ring-2 ring-indigo-brand ring-offset-1 font-extrabold';

                    return (
                      <button
                        key={q.id}
                        onClick={() => setCurrentIndex(idx)}
                        className={`h-9 rounded-lg border text-xs font-bold flex items-center justify-center transition-all ${colorClass}`}
                      >
                        {q.type === 'programming' ? <Code2 className="w-3.5 h-3.5" /> : idx + 1}
                      </button>
                    );
                  })}
                </div>

                {/* Final Submit CTA */}
                <div className="pt-4 border-t border-pearl-100">
                  <Button
                    variant="electric"
                    className="w-full"
                    size="sm"
                    onClick={() => setIsSubmitModalOpen(true)}
                  >
                    Submit Examination
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
      )}

      {/* Slide-Over Question Palette Drawer (Available anywhere, especially in IDE mode) */}
      {isPaletteDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end animate-fadeIn">
          <div className="w-full max-w-xs bg-white dark:bg-midnight-900 border-l border-pearl-200 dark:border-midnight-800 p-5 flex flex-col justify-between shadow-2xl animate-slideLeft">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-pearl-200 dark:border-midnight-800">
                <div className="flex items-center gap-2">
                  <Grid className="w-4 h-4 text-indigo-brand" />
                  <h3 className="text-sm font-bold text-midnight-950 dark:text-white uppercase tracking-wider">
                    Question Palette
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPaletteDrawerOpen(false)}
                  className="p-1 rounded-lg text-midnight-500 hover:text-midnight-950 dark:text-pearl-400 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Status Legend */}
              <div className="grid grid-cols-2 gap-2 text-[10px] font-semibold text-midnight-600 dark:text-pearl-400 pb-2 border-b border-pearl-100 dark:border-midnight-800">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Answered ({answeredCount})
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-purple-500" /> Review
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-pearl-200 dark:bg-midnight-700" /> Unanswered
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded border border-indigo-brand" /> Current
                </div>
              </div>

              {/* Badges Grid */}
              <div className="grid grid-cols-5 gap-2 max-h-[55vh] overflow-y-auto pr-1">
                {questions.map((q: any, idx: number) => {
                  const hasAnswer = Boolean(answers[q.id]);
                  const isReview = reviews[q.id];
                  const isCurrent = idx === currentIndex;

                  let colorClass =
                    'bg-pearl-100 dark:bg-midnight-800 text-midnight-700 dark:text-pearl-300 border-pearl-200 dark:border-midnight-700';
                  if (hasAnswer) colorClass = 'bg-emerald-600 text-white border-emerald-600';
                  if (isReview) colorClass = 'bg-purple-600 text-white border-purple-600';
                  if (isCurrent) colorClass += ' ring-2 ring-indigo-brand ring-offset-1 font-extrabold';

                  return (
                    <button
                      key={q.id}
                      onClick={() => {
                        setCurrentIndex(idx);
                        setIsPaletteDrawerOpen(false);
                      }}
                      className={`h-9 rounded-lg border text-xs font-mono font-bold flex items-center justify-center transition-all ${colorClass}`}
                    >
                      {q.type === 'programming' ? <Code2 className="w-3.5 h-3.5" /> : idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-pearl-200 dark:border-midnight-800 space-y-2">
              <Button
                variant="electric"
                className="w-full"
                size="sm"
                onClick={() => {
                  setIsPaletteDrawerOpen(false);
                  setIsSubmitModalOpen(true);
                }}
              >
                Finish Examination
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal Before Final Submission */}
      <Modal
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        title={t('exam.confirmSubmitTitle')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-midnight-600 dark:text-pearl-400 leading-relaxed">
            Are you sure you want to finalize your examination? Once submitted, all your answers and
            programming code solutions will be graded and you cannot re-enter.
          </p>

          <div className="p-3.5 rounded-xl bg-pearl-100 dark:bg-midnight-900 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-midnight-600 dark:text-pearl-400">Total Questions:</span>
              <span className="font-bold text-midnight-900 dark:text-white">{questions.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">Answered:</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">{answeredCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-rose-600 dark:text-rose-400 font-bold">Unanswered:</span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                {questions.length - answeredCount}
              </span>
            </div>
          </div>

          {session?.exam?.requireExitPassword && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                <Lock className="w-3.5 h-3.5" />
                <span>Invigilator Exit Password Required</span>
              </div>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                This examination is protected with an exit password. Your teacher or invigilator must enter the password to allow you to exit and submit.
              </p>
              <input
                type="password"
                required
                placeholder="Enter Exit Password"
                value={exitPassword}
                onChange={(e) => setExitPassword(e.target.value)}
                className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-midnight-900 px-3 py-1.5 text-xs text-midnight-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setIsSubmitModalOpen(false)}>
              {t('exam.continueWorking')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleInitiateSubmit}
              isLoading={isSubmitting}
            >
              {t('exam.submitNow')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* 📹 AI Face & Voice Proctor Live PIP HUD (Only if enabled by staff) */}
      {isProctoringEnabled && (
        <AIProctorHUD
          videoRef={videoRef}
          bindVideoElement={bindVideoElement}
          isReady={isProctorReady}
          hasPermissions={hasProctorPermissions}
          permissionError={proctorPermissionError}
          faceStatus={faceStatus}
          voiceStatus={voiceStatus}
          faceCount={faceCount}
          audioLevel={audioLevel}
          motionLevel={motionLevel}
          faceCenter={faceCenter}
          warningCount={proctorWarningCount}
          maxStrikes={maxStrikes}
          onRetryPermissions={startProctoring}
        />
      )}

      {/* ⚠️ AI Malpractice Warning & Auto-Submit Modal (Only if proctoring active) */}
      {isProctoringEnabled && (
        <MalpracticeModal
          violation={activeWarning}
          warningCount={proctorWarningCount}
          maxStrikes={maxStrikes}
          isTerminated={isSubmittingTerminated}
          onDismiss={dismissWarning}
        />
      )}

      {/* 🚨 Direct Real-Time Alert from Proctor to THIS Specific Student */}
      {directProctorAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-midnight-950/80 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl bg-midnight-900 border-2 border-rose-500 shadow-2xl shadow-rose-600/30 text-white overflow-hidden">
            <div className="bg-gradient-to-r from-rose-600 to-amber-600 px-5 py-3.5 flex items-center gap-2.5">
              <ShieldAlert className="w-6 h-6 text-white shrink-0 animate-bounce" />
              <div>
                <h3 className="text-sm font-extrabold uppercase tracking-wide">
                  {t('exam.directAlertTitle')}
                </h3>
                <p className="text-[11px] text-white/90">
                  From {directProctorAlert.senderName || 'Exam Proctor'} •{' '}
                  {new Date(directProctorAlert.sentAt).toLocaleTimeString()}
                </p>
              </div>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-100 leading-relaxed font-medium">
                {directProctorAlert.message}
              </div>
              <p className="text-[11px] text-pearl-300">
                Please adhere strictly to examination rules. Reaching 5 malpractice strikes will auto-submit your test.
              </p>
              <div className="flex flex-col sm:flex-row justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-white/20 text-pearl-100 hover:bg-white/10"
                  onClick={() => speak(`${t('exam.directAlertTitle')}. ${directProctorAlert.message}`)}
                  leftIcon={<Volume2 className="w-4 h-4" />}
                >
                  {t('exam.readAlertAloud')}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={handleAcknowledgeDirectAlert}
                  leftIcon={<CheckCircle2 className="w-4 h-4" />}
                >
                  {t('exam.ackResume')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🎙️ Feature 1: AI Socratic Viva Code Defense Modal */}
      {session?.exam?.enableSocraticViva && isVivaModalOpen && vivaCode.trim().length > 0 && (
        <SocraticVivaModal
          isOpen={isVivaModalOpen}
          onComplete={handleFinalSubmit}
          attemptId={attemptId || ''}
          problemTitle={primaryCodingQ?.programmingDetails?.title || primaryCodingQ?.title || 'Programming Challenge'}
          problemStatement={
            primaryCodingQ?.programmingDetails?.problemStatement ||
            primaryCodingQ?.text ||
            primaryCodingQ?.programmingDetails?.title ||
            'Programming Challenge'
          }
          studentCode={vivaCode}
          language={vivaLang}
        />
      )}
    </div>
  );
};

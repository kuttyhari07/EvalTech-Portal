import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import {
  CheckCircle2,
  XCircle,
  Search,
  ArrowLeft,
  Calendar,
  AlertTriangle,
  Sparkles,
  Brain,
  Copy,
  Check,
  BarChart2,
  TrendingUp,
  ShieldCheck,
  Github,
  Share2,
  Download,
  ExternalLink,
  Volume2,
} from 'lucide-react';
import { downloadCertificatePdf } from '../../utils/certificatePdf';

export const StudentResultView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { t, speak, autoSpeak } = useLanguage();
  const initialEmail = searchParams.get('email') || '';
  const initialExamCode = searchParams.get('examCode') || '';

  const [email, setEmail] = useState(initialEmail);
  const [examCode, setExamCode] = useState(initialExamCode);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(Boolean(initialEmail && initialExamCode));
  const [error, setError] = useState<string | null>(null);

  // AI Code Reviews
  const [aiReviews, setAiReviews] = useState<
    Record<number, { loading: boolean; data?: any; error?: string }>
  >({});
  const [copiedReviewCode, setCopiedReviewCode] = useState<number | null>(null);

  // Skill Gap & Mastery Analytics
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Portfolio Export & Skill DNA
  const [showPortfolioModal, setShowPortfolioModal] = useState(false);
  const [portfolioData, setPortfolioData] = useState<any>(null);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);
  const [portfolioCopied, setPortfolioCopied] = useState(false);

  const fetchResult = async (userEmail: string, code: string) => {
    if (!userEmail || !code) return;
    setLoading(true);
    setError(null);

    try {
      const res = await api.get(
        `/results/student-view?email=${encodeURIComponent(userEmail.trim())}&examCode=${encodeURIComponent(
          code.trim()
        )}`
      );
      setResult(res.data?.data);
    } catch (err: any) {
      setError(err.message || 'No released results found for these details.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialEmail && initialExamCode) {
      fetchResult(initialEmail, initialExamCode);
    }
  }, [initialEmail, initialExamCode]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    fetchResult(email, examCode);
  };

  const handleRequestAiReview = async (questionIndex: number, q: any) => {
    const rawCode = (typeof q.studentAnswer === 'string' ? q.studentAnswer : '')?.trim();

    if (!rawCode || rawCode === '// No code submitted') {
      setAiReviews((prev) => ({
        ...prev,
        [questionIndex]: {
          loading: false,
          error: 'No source code was submitted for this question to review. Submitting a solution is required for AI feedback.',
        },
      }));
      return;
    }

    setAiReviews((prev) => ({
      ...prev,
      [questionIndex]: { loading: true },
    }));

    try {
      const res = await api.post('/ai/review-code', {
        sourceCode: rawCode,
        code: rawCode,
        language: q.programmingLanguage || 'python',
        problemStatement: q.questionText || '',
        problemTitle: `Q${questionIndex + 1}: ${q.questionText || 'Coding Problem'}`,
      });

      setAiReviews((prev) => ({
        ...prev,
        [questionIndex]: { loading: false, data: res.data?.data },
      }));
    } catch (err: any) {
      setAiReviews((prev) => ({
        ...prev,
        [questionIndex]: { loading: false, error: err.message || 'AI Review generation failed.' },
      }));
    }
  };

  const handleCopySnippet = (index: number, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedReviewCode(index);
    setTimeout(() => setCopiedReviewCode(null), 2000);
  };

  const handleToggleAnalytics = async () => {
    if (showAnalytics) {
      setShowAnalytics(false);
      return;
    }

    if (analyticsData) {
      setShowAnalytics(true);
      return;
    }

    if (!email) return;
    setLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const res = await api.get(`/results/student/analytics?email=${encodeURIComponent(email.trim())}`);
      setAnalyticsData(res.data?.data);
      setShowAnalytics(true);
    } catch (err: any) {
      setAnalyticsError(err.message || 'Failed to calculate topic mastery analytics.');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const handleExportPortfolio = async () => {
    if (!result?.resultId) return;
    setLoadingPortfolio(true);
    try {
      const res = await api.get(`/ai-advanced/results/${result.resultId}/portfolio`);
      setPortfolioData(res.data?.data);
      setShowPortfolioModal(true);
    } catch (err: any) {
      alert(err.message || 'Failed to generate GitHub Portfolio bundle');
    } finally {
      setLoadingPortfolio(false);
    }
  };

  const handleShareLinkedIn = () => {
    const certUrl = result?.portfolioToken
      ? `${window.location.origin}/verify-credential/${result.portfolioToken}`
      : window.location.href;
    const url = encodeURIComponent(certUrl);
    const title = encodeURIComponent(
      `Officially Certified in ${result?.examTitle || 'Software Engineering'} on EvalTech!`
    );
    window.open(
      `https://www.linkedin.com/sharing/share-offsite/?url=${url}&title=${title}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleDownloadFile = (fileName: string, content: string) => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-pearl-50 text-midnight-900 py-8 sm:py-12 px-3 sm:px-6 lg:px-8 overflow-x-hidden">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Top Brand Link */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/" className="inline-flex items-center gap-2 shrink-0">
            <img
              src="/logo.png"
              alt="EvalTech"
              className="w-8 h-8 rounded-full object-cover shadow-sm ring-1 ring-indigo-500/20"
            />
            <span className="text-xl font-extrabold text-midnight-950">
              Eval<span className="text-indigo-brand">Tech</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            <LanguageSwitcher compact showGuideButton />
            <Link to="/" className="text-xs font-bold text-midnight-600 hover:text-indigo-brand flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> {t('nav.returnHome')}
            </Link>
          </div>
        </div>

        {/* Lookup Card if not loaded */}
        <Card className="shadow-lg border-pearl-200">
          <CardHeader>
            <CardTitle>{t('result.portalTitle')}</CardTitle>
            <CardDescription>
              {t('result.portalSub')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label={t('auth.emailLabel')}
                required
                type="email"
                placeholder="your.email@edu.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label={t('student.enterExamCode')}
                required
                placeholder="e.g. EVT-842"
                value={examCode}
                onChange={(e) => setExamCode(e.target.value.toUpperCase())}
              />
              <div className="flex items-end">
                <Button type="submit" variant="primary" className="w-full" isLoading={loading}>
                  {t('result.viewScorecard')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && <LoadingSkeleton count={3} className="h-32" />}

        {/* Result Report Display */}
        {result && !loading && (
          <div className="space-y-6">
            <Card className="shadow-xl border-pearl-200">
              <CardContent className="pt-6 space-y-6">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-pearl-100">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-indigo-brand font-mono">
                      Official Performance Report
                    </span>
                    <h3 className="text-xl font-extrabold text-midnight-950 mt-0.5">
                      {result.examTitle}
                    </h3>
                    <p className="text-xs text-midnight-600">
                      Subject: {result.examSubject} • Candidate: {result.student?.name}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Volume2 className="w-3.5 h-3.5 text-indigo-brand" />}
                      onClick={() =>
                        speak(
                          `${result.examTitle}. ${result.student?.name || ''}. ${t('result.totalScore')}: ${result.totalScore} / ${result.maxScore}. ${t('result.percentage')}: ${result.percentage}%. ${result.isPassed ? t('result.passed') : t('result.notPassed')}.`
                        )
                      }
                    >
                      {t('result.readResultAloud')}
                    </Button>
                    <Badge variant={result.isPassed ? 'success' : 'danger'} className="text-xs px-3 py-1">
                      {result.isPassed ? t('result.passed') : t('result.notPassed')}
                    </Badge>
                  </div>
                </div>

                {/* Score Big Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                  <div className="p-3 sm:p-4 rounded-xl bg-pearl-50 border border-pearl-200 text-center">
                    <span className="text-[10px] font-bold uppercase text-midnight-600">{t('result.totalScore')}</span>
                    <div className="text-xl sm:text-2xl font-extrabold text-midnight-950 mt-1">
                      {result.totalScore} / {result.maxScore}
                    </div>
                  </div>

                  <div className="p-3 sm:p-4 rounded-xl bg-pearl-50 border border-pearl-200 text-center">
                    <span className="text-[10px] font-bold uppercase text-midnight-600">{t('result.percentage')}</span>
                    <div className="text-xl sm:text-2xl font-extrabold text-indigo-brand mt-1">
                      {result.percentage}%
                    </div>
                  </div>

                  {result.programmingMaxScore && result.programmingMaxScore > 0 ? (
                    <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 text-center">
                      <span className="text-[10px] font-bold uppercase text-purple-700">Programming Score</span>
                      <div className="text-2xl font-extrabold text-purple-900 mt-1">
                        {result.programmingScore || 0} / {result.programmingMaxScore}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-pearl-50 border border-pearl-200 text-center">
                      <span className="text-[10px] font-bold uppercase text-midnight-600">Status</span>
                      <div className="text-xl font-extrabold text-emerald-600 mt-1">
                        {result.isPassed ? 'Passed' : 'Failed'}
                      </div>
                    </div>
                  )}

                  <div className="p-4 rounded-xl bg-pearl-50 border border-pearl-200 text-center">
                    <span className="text-[10px] font-bold uppercase text-midnight-600">Evaluated On</span>
                    <div className="text-xs font-semibold text-midnight-800 mt-2">
                      {new Date(result.evaluatedAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                {/* Verified Skill DNA & Socratic Viva Summary */}
                {result.skillDna && result.skillDna.length > 0 && (
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white shadow-xl space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-indigo-800/60">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center border border-indigo-500/30">
                          <Brain className="w-4 h-4 text-indigo-300" />
                        </div>
                        <div>
                          <h4 className="text-sm font-extrabold tracking-tight">Verified Skill DNA & Cognitive Profile</h4>
                          <span className="text-[11px] text-indigo-300 font-mono">Validated by Autonomous Scoring & AI Defense</span>
                        </div>
                      </div>
                      {result.isPassed && result.portfolioToken && (
                        <Link
                          to={`/verify-credential/${result.portfolioToken}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-lg border border-emerald-500/30 hover:bg-emerald-500/20 transition-colors"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          View Certified Badge
                        </Link>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {result.skillDna.map((cat: any, idx: number) => (
                        <div key={idx} className="p-3 rounded-xl bg-slate-950/60 border border-indigo-800/40 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-200">{cat.category}</span>
                            <span className="font-mono font-bold text-indigo-300">{cat.score}%</span>
                          </div>
                          <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-400 rounded-full"
                              style={{ width: `${cat.score}%` }}
                            />
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            Top {100 - (cat.percentile || 90)}% candidate percentile
                          </div>
                        </div>
                      ))}
                    </div>

                    {result.socraticViva && (
                      <div className="p-3 rounded-xl bg-indigo-900/40 border border-indigo-700/50 flex items-start gap-3 text-xs">
                        <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">Socratic Oral Defense Score:</span>
                            <span className="font-mono font-bold text-emerald-300">
                              {result.socraticViva.vivaScore ?? result.socraticViva.score}%
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-800 font-mono text-indigo-200 uppercase">
                              {result.socraticViva.conceptualClarity || 'verified'}
                            </span>
                          </div>
                          {result.socraticViva.feedback && (
                            <p className="text-[11px] text-slate-300 mt-1 italic leading-relaxed">
                              "{result.socraticViva.feedback}"
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Action buttons: Certificate PDF (Passed only), GitHub Portfolio & LinkedIn */}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      {result.isPassed && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            downloadCertificatePdf({
                              studentName: result.student?.name || 'Candidate',
                              rollNo: result.student?.rollNo,
                              examTitle: result.examTitle,
                              subject: result.examSubject,
                              score: result.totalScore,
                              maxScore: result.maxScore,
                              percentage: result.percentage,
                              isPassed: true,
                              evaluatedAt: result.evaluatedAt,
                              verificationToken: result.portfolioToken,
                              verificationUrl: result.portfolioToken
                                ? `${window.location.origin}/verify-credential/${result.portfolioToken}`
                                : undefined,
                              skillDna: result.skillDna,
                            })
                          }
                          leftIcon={<Download className="w-3.5 h-3.5" />}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white"
                        >
                          Certificate PDF
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={handleExportPortfolio}
                        isLoading={loadingPortfolio}
                        leftIcon={<Github className="w-3.5 h-3.5" />}
                        className="bg-indigo-600 hover:bg-indigo-500 text-white"
                      >
                        🚀 Export to GitHub Portfolio
                      </Button>
                      {result.isPassed && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleShareLinkedIn}
                          leftIcon={<Share2 className="w-3.5 h-3.5 text-[#0A66C2]" />}
                          className="border-indigo-700/60 text-slate-200 hover:bg-indigo-900/60"
                        >
                          💼 Share Credential to LinkedIn
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {/* Skill Gap & Topic Mastery Analytics Toggle */}
                <div className="pt-2">
                  <div className="flex items-center justify-between">
                    <Button
                      type="button"
                      variant={showAnalytics ? 'primary' : 'outline'}
                      size="sm"
                      leftIcon={<BarChart2 className="w-4 h-4 text-indigo-brand" />}
                      onClick={handleToggleAnalytics}
                      isLoading={loadingAnalytics}
                    >
                      {showAnalytics ? 'Hide Mastery Analytics' : '📊 View My Skill Gap & Mastery Heatmap'}
                    </Button>
                  </div>

                  {analyticsError && (
                    <div className="p-3 mt-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{analyticsError}</span>
                    </div>
                  )}

                  {showAnalytics && analyticsData && (() => {
                    const overallStats = analyticsData?.overallStats || {
                      totalQuestions:
                        analyticsData?.topics?.reduce((acc: number, t: any) => acc + (t.totalQuestions || 0), 0) || 0,
                      overallAccuracy: analyticsData?.averagePercentage || 0,
                    };
                    const strongList =
                      analyticsData?.masteryCategories?.strong ??
                      analyticsData?.topics
                        ?.filter((t: any) => (t.accuracyPercent ?? t.accuracy ?? 0) >= 75)
                        ?.map((t: any) => t.topic) ??
                      [];
                    const moderateList =
                      analyticsData?.masteryCategories?.moderate ??
                      analyticsData?.topics
                        ?.filter(
                          (t: any) =>
                            (t.accuracyPercent ?? t.accuracy ?? 0) >= 50 &&
                            (t.accuracyPercent ?? t.accuracy ?? 0) < 75
                        )
                        ?.map((t: any) => t.topic) ??
                      [];
                    const weakList =
                      analyticsData?.masteryCategories?.weak ??
                      analyticsData?.topics
                        ?.filter((t: any) => (t.accuracyPercent ?? t.accuracy ?? 0) < 50)
                        ?.map((t: any) => t.topic) ??
                      [];

                    const topicBreakdown =
                      analyticsData?.topicBreakdown || analyticsData?.topics || [];
                    const coachRecommendation =
                      analyticsData?.studyCoachRecommendations ||
                      analyticsData?.coachingFeedback?.recommendation ||
                      '';

                    return (
                      <div className="mt-4 p-5 rounded-2xl bg-white border border-indigo-100 shadow-md space-y-5 animate-fadeIn">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-pearl-100">
                          <div>
                            <h4 className="text-sm font-extrabold text-midnight-950 flex items-center gap-2">
                              <TrendingUp className="w-4 h-4 text-indigo-brand" />
                              Comprehensive Skill Gap & Topic Mastery Breakdown
                            </h4>
                            <p className="text-xs text-midnight-500">
                              Evaluated across {overallStats.totalQuestions} questions with {overallStats.overallAccuracy}% aggregate accuracy
                            </p>
                          </div>
                          <Badge variant="purple">
                            Grade: {overallStats.overallAccuracy >= 75 ? 'Mastery Tier' : overallStats.overallAccuracy >= 50 ? 'Intermediate' : 'Foundational'}
                          </Badge>
                        </div>

                        {/* Mastery Category Counts */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                            <span className="text-[10px] font-bold uppercase text-emerald-800 block">Strong Topics (≥75%)</span>
                            <span className="text-xl font-extrabold text-emerald-950">{strongList.length}</span>
                            <span className="text-[11px] text-emerald-700 block truncate mt-0.5">
                              {strongList.join(', ') || 'Keep practicing!'}
                            </span>
                          </div>

                          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                            <span className="text-[10px] font-bold uppercase text-amber-800 block">Moderate Topics (50-74%)</span>
                            <span className="text-xl font-extrabold text-amber-950">{moderateList.length}</span>
                            <span className="text-[11px] text-amber-700 block truncate mt-0.5">
                              {moderateList.join(', ') || 'None in this tier'}
                            </span>
                          </div>

                          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
                            <span className="text-[10px] font-bold uppercase text-rose-800 block">Needs Focus (&lt;50%)</span>
                            <span className="text-xl font-extrabold text-rose-950">{weakList.length}</span>
                            <span className="text-[11px] text-rose-700 block truncate mt-0.5">
                              {weakList.join(', ') || 'No weak areas identified! 🌟'}
                            </span>
                          </div>
                        </div>

                        {/* Topic-wise Progress Bars */}
                        {topicBreakdown.length > 0 && (
                          <div className="space-y-3">
                            <h5 className="text-xs font-bold text-midnight-900 uppercase tracking-wider">Topic Accuracy Bars</h5>
                            <div className="space-y-2">
                              {topicBreakdown.map((t: any, idx: number) => {
                                const acc = t.accuracy ?? t.accuracyPercent ?? 0;
                                return (
                                  <div key={idx} className="p-3 rounded-xl bg-pearl-50 border border-pearl-200 space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-bold text-midnight-900">{t.topic}</span>
                                      <span className="font-mono font-bold text-indigo-brand">
                                        {t.correctQuestions ?? t.correct ?? 0}/{t.totalQuestions ?? t.total ?? 0} ({acc}%)
                                      </span>
                                    </div>
                                    <div className="w-full bg-pearl-200 rounded-full h-2 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all ${
                                          acc >= 75
                                            ? 'bg-emerald-500'
                                            : acc >= 50
                                            ? 'bg-amber-500'
                                            : 'bg-rose-500'
                                        }`}
                                        style={{ width: `${acc}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* AI Study Coach Recommendation */}
                        {coachRecommendation && (
                          <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200 space-y-2">
                            <div className="flex items-center gap-2 text-indigo-900 font-bold text-xs">
                              <Sparkles className="w-4 h-4 text-indigo-600" />
                              <span>AI Study Coach Recommendation</span>
                            </div>
                            <p className="text-xs text-indigo-950 leading-relaxed font-medium">
                              {coachRecommendation}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Question-wise Breakdown with Explanations */}
                {result.questionBreakdown && result.questionBreakdown.length > 0 && (
                  <div className="space-y-4 pt-4 border-t border-pearl-100">
                    <h4 className="text-sm font-bold text-midnight-950">
                      Question Evaluation & Explanations
                    </h4>
                    <div className="space-y-3">
                      {result.questionBreakdown.map((q: any, i: number) => {
                        const reviewState = aiReviews[i];

                        return (
                          <div key={i} className="p-4 rounded-xl border border-pearl-200 bg-white space-y-3 text-xs">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-midnight-900">Q{i + 1}: {q.questionText}</span>
                                <span className="text-[10px] font-mono uppercase bg-pearl-100 text-midnight-600 px-1.5 py-0.5 rounded">
                                  {q.questionType}
                                </span>
                              </div>
                              <Badge variant={q.isCorrect ? 'success' : q.isPartial ? 'warning' : 'danger'}>
                                {q.marksObtained} / {q.maxMarks} Marks
                              </Badge>
                            </div>

                            {q.questionType === 'programming' ? (
                              <div className="space-y-2 pt-1">
                                <div className="flex items-center justify-between text-[11px] bg-midnight-900 text-pearl-200 px-3 py-1.5 rounded-t-lg font-mono">
                                  <span>Language: {q.programmingLanguage?.toUpperCase() || 'CODE'}</span>
                                  <span>
                                    Verdict: {q.programmingVerdict || (q.isCorrect ? 'Accepted' : 'Wrong Answer')} • Tests: {q.passedTestCasesCount || 0}/{q.totalTestCasesCount || 0}
                                  </span>
                                </div>
                                <pre className="p-3 rounded-b-lg bg-midnight-950 text-emerald-300 font-mono text-xs overflow-x-auto border border-midnight-800 max-h-48">
                                  <code>{String(q.studentAnswer || '// No code submitted')}</code>
                                </pre>

                                {/* AI Code Review Trigger Button */}
                                <div className="pt-1">
                                  <Button
                                    type="button"
                                    variant="electric"
                                    size="sm"
                                    leftIcon={<Brain className="w-3.5 h-3.5" />}
                                    onClick={() => handleRequestAiReview(i, q)}
                                    isLoading={reviewState?.loading}
                                  >
                                    {reviewState?.data ? 'Re-analyze with AI' : '🧠 AI Code Review & Feedback'}
                                  </Button>
                                </div>

                                {/* AI Review Feedback Panel */}
                                {reviewState?.error && (
                                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                                    {reviewState.error}
                                  </div>
                                )}

                                {reviewState?.data && (
                                  <div className="p-4 rounded-xl bg-pearl-50 border border-indigo-200 space-y-3 mt-2 animate-fadeIn">
                                    <div className="flex items-center justify-between border-b border-pearl-200 pb-2">
                                      <div className="flex items-center gap-2">
                                        <Sparkles className="w-4 h-4 text-indigo-600" />
                                        <span className="font-extrabold text-midnight-950 text-xs">
                                          Gemini Code Intelligence Analysis
                                        </span>
                                      </div>
                                      <Badge variant="purple" className="text-[11px] font-mono">
                                        Score: {reviewState.data.cleanlinessScore}/100
                                      </Badge>
                                    </div>

                                    {/* Complexity Grid */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                      <div className="p-2.5 rounded-lg bg-white border border-pearl-200">
                                        <span className="font-bold text-midnight-800 block">Time Complexity</span>
                                        <div className="font-mono text-indigo-brand mt-0.5">
                                          Current: {reviewState.data.timeComplexity?.current || 'N/A'} • Optimal: {reviewState.data.timeComplexity?.optimal || 'N/A'}
                                        </div>
                                      </div>
                                      <div className="p-2.5 rounded-lg bg-white border border-pearl-200">
                                        <span className="font-bold text-midnight-800 block">Space Complexity</span>
                                        <div className="font-mono text-indigo-brand mt-0.5">
                                          Current: {reviewState.data.spaceComplexity?.current || 'N/A'} • Optimal: {reviewState.data.spaceComplexity?.optimal || 'N/A'}
                                        </div>
                                      </div>
                                    </div>

                                    {/* Strengths & Risks */}
                                    {reviewState.data.strengths?.length > 0 && (
                                      <div className="space-y-1">
                                        <span className="font-bold text-emerald-800 block text-[11px]">Key Strengths:</span>
                                        <ul className="list-disc list-inside text-[11px] text-midnight-700 space-y-0.5">
                                          {reviewState.data.strengths.map((str: string, sIdx: number) => (
                                            <li key={sIdx}>{str}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {reviewState.data.potentialRisks?.length > 0 && (
                                      <div className="space-y-1">
                                        <span className="font-bold text-amber-800 block text-[11px]">Edge Cases & Risks:</span>
                                        <ul className="list-disc list-inside text-[11px] text-midnight-700 space-y-0.5">
                                          {reviewState.data.potentialRisks.map((risk: string, rIdx: number) => (
                                            <li key={rIdx}>{risk}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {/* Recommendations */}
                                    {reviewState.data.recommendations?.length > 0 && (
                                      <div className="space-y-1">
                                        <span className="font-bold text-indigo-800 block text-[11px]">Actionable Suggestions:</span>
                                        <ul className="list-disc list-inside text-[11px] text-midnight-700 space-y-0.5">
                                          {reviewState.data.recommendations.map((rec: string, recIdx: number) => (
                                            <li key={recIdx}>{rec}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {/* Refactored Snippet */}
                                    {reviewState.data.refactoredCode && (
                                      <div className="space-y-1.5 pt-1">
                                        <div className="flex items-center justify-between">
                                          <span className="font-bold text-midnight-900 text-[11px]">
                                            Optimized / Clean Implementation:
                                          </span>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => handleCopySnippet(i, reviewState.data.refactoredCode)}
                                            leftIcon={copiedReviewCode === i ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                            className="text-[10px] h-7 px-2"
                                          >
                                            {copiedReviewCode === i ? 'Copied' : 'Copy'}
                                          </Button>
                                        </div>
                                        <pre className="p-3 rounded-lg bg-midnight-950 text-indigo-200 font-mono text-[11px] overflow-x-auto border border-midnight-800 max-h-56">
                                          <code>{reviewState.data.refactoredCode}</code>
                                        </pre>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                                <div className="p-2.5 rounded-lg bg-pearl-50 border border-pearl-200">
                                  <span className="font-bold text-midnight-700 block">Your Response:</span>
                                  <span className="font-mono text-midnight-900">
                                    {Array.isArray(q.studentAnswer) ? q.studentAnswer.join(', ') : String(q.studentAnswer || 'Unanswered')}
                                  </span>
                                </div>
                                <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
                                  <span className="font-bold text-emerald-800 block">Correct Answer:</span>
                                  <span className="font-mono text-emerald-950 font-semibold">
                                    {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(', ') : String(q.correctAnswer)}
                                  </span>
                                </div>
                              </div>
                            )}

                            {q.explanation && (
                              <p className="text-[11px] text-midnight-600 bg-pearl-50 p-2 rounded-lg border border-pearl-200 mt-1">
                                <strong>Explanation:</strong> {q.explanation}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* GitHub Portfolio Bundle Modal */}
        <Modal
          isOpen={showPortfolioModal}
          onClose={() => setShowPortfolioModal(false)}
          title="🚀 Verified GitHub Portfolio Exporter"
          size="lg"
        >
          {portfolioData && (
            <div className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 flex items-start gap-3">
                <Github className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-xs">Ready-to-Push Verified Repository Bundle</h4>
                  <p className="text-[11px] text-indigo-800 mt-0.5 leading-relaxed">
                    This bundle includes your verified algorithmic code solutions, complexity benchmarks, and a rich README with an official tamper-proof credential badge link.
                  </p>
                </div>
              </div>

              {/* Solution Files List */}
              {portfolioData.files && portfolioData.files.length > 0 && (
                <div className="space-y-2">
                  <span className="font-bold text-midnight-900 block font-mono">
                    Generated Code Files ({portfolioData.files.length})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {portfolioData.files.map((f: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg border border-pearl-200 bg-pearl-50 flex items-center justify-between"
                      >
                        <span className="font-mono font-bold text-midnight-800 truncate">{f.fileName}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDownloadFile(f.fileName, f.code)}
                          leftIcon={<Download className="w-3 h-3 text-indigo-brand" />}
                          className="h-6 text-[10px] px-2"
                        >
                          Download
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* README Preview & Copy */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-midnight-900 font-mono">Repository README.md</span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownloadFile('README.md', portfolioData.readmeContent)}
                      leftIcon={<Download className="w-3 h-3" />}
                      className="h-7 text-[10px] px-2"
                    >
                      Download README.md
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(portfolioData.readmeContent);
                        setPortfolioCopied(true);
                        setTimeout(() => setPortfolioCopied(false), 2000);
                      }}
                      leftIcon={portfolioCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      className="h-7 text-[10px] px-2"
                    >
                      {portfolioCopied ? 'Copied' : 'Copy Markdown'}
                    </Button>
                  </div>
                </div>
                <pre className="p-3.5 rounded-xl bg-midnight-950 text-indigo-200 font-mono text-[11px] overflow-x-auto border border-midnight-800 max-h-64 leading-relaxed">
                  <code>{portfolioData.readmeContent}</code>
                </pre>
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPortfolioModal(false)}
                >
                  Done
                </Button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </div>
  );
};

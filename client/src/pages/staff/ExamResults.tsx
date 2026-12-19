import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { ExamResultItem, ExamItem } from '../../types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  BarChart3,
  Mail,
  Send,
  Eye,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  Edit3,
  Download,
  Printer,
  Radio,
  Activity,
  FileSpreadsheet,
  Award,
  Target,
  TrendingDown,
} from 'lucide-react';
import { LiveExamMonitorModal } from '../../components/proctor/LiveExamMonitorModal';
import { ThoughtPlaybackModal } from '../../components/exam/ThoughtPlaybackModal';
import { downloadCertificatePdf } from '../../utils/certificatePdf';

export const StaffExamResults: React.FC = () => {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const examId = searchParams.get('examId');

  const [exams, setExams] = useState<ExamItem[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>(examId || '');
  const [examMeta, setExamMeta] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [itemAnalytics, setItemAnalytics] = useState<any>(null);
  const [results, setResults] = useState<ExamResultItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Release & Email state
  const [isReleasing, setIsReleasing] = useState(false);
  const [isEmailing, setIsEmailing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isMonitoringOpen, setIsMonitoringOpen] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Subjective Grading Modal
  const [activeGradingResult, setActiveGradingResult] = useState<ExamResultItem | null>(null);
  const [gradingQuestionId, setGradingQuestionId] = useState<string>('');
  const [gradingMarks, setGradingMarks] = useState<number>(0);
  const [gradingFeedback, setGradingFeedback] = useState<string>('');
  const [draftMarksMap, setDraftMarksMap] = useState<Record<string, number>>({});
  const [draftFeedbackMap, setDraftFeedbackMap] = useState<Record<string, string>>({});
  const [savingGrade, setSavingGrade] = useState(false);
  const [aiGradingQId, setAiGradingQId] = useState<string | null>(null);
  const [isBulkAiGrading, setIsBulkAiGrading] = useState(false);

  // AI vs Teacher Marks Calibration (50-Answer Benchmark) Modal
  const [isComparisonOpen, setIsComparisonOpen] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonData, setComparisonData] = useState<any>(null);
  const [benchmarkCustomJson, setBenchmarkCustomJson] = useState('');
  const [showCustomJsonInput, setShowCustomJsonInput] = useState(false);

  // Thought Playback Telemetry Modal
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [showThoughtPlayback, setShowThoughtPlayback] = useState(false);

  const handleExportCsv = async () => {
    if (!selectedExamId) return;
    setIsExporting(true);
    try {
      const token = localStorage.getItem('evaltech_auth_token');
      const response = await fetch(`/api/results/exam/${selectedExamId}/export-csv`, {
        credentials: 'include',
        headers: {
          Authorization: token ? `Bearer ${token}` : '',
        },
      });
      if (!response.ok) throw new Error('Failed to generate results CSV.');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeTitle = (examMeta?.title || 'exam').replace(/[^a-zA-Z0-9_-]/g, '_');
      a.download = `${safeTitle}_results.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setActionSuccess('Official CSV report exported successfully!');
      setTimeout(() => setActionSuccess(null), 3000);
    } catch (err: any) {
      alert(err.message || 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportGoogleSheets = async () => {
    if (!results || results.length === 0) return;

    const headers = [
      'Rank',
      'Student Name',
      'Roll Number',
      'Email',
      'Total Marks',
      'Max Marks',
      'Percentage (%)',
      'Status',
      'Coding Marks',
      'Submitted At',
    ];

    const tsvRows = results.map((r, idx) =>
      [
        idx + 1,
        r.studentInfo?.name || 'Student',
        r.studentInfo?.rollNo || '-',
        r.studentInfo?.email || '-',
        r.totalScore,
        r.maxScore,
        `${r.percentage}%`,
        r.isPassed ? 'PASSED' : 'FAILED',
        r.programmingScore || 0,
        new Date(r.evaluatedAt).toLocaleString(),
      ]
        .map((cell) => String(cell).replace(/\t|\n|\r/g, ' '))
        .join('\t')
    );

    const tsvContent = [headers.join('\t'), ...tsvRows].join('\n');
    try {
      await navigator.clipboard.writeText(tsvContent);
    } catch {
      // Clipboard may be restricted in headless contexts
    }

    window.open('https://sheets.new', '_blank', 'noopener,noreferrer');
    setActionSuccess('Copied results table for Google Sheets — press Ctrl+V inside the opened Sheet!');
    setTimeout(() => setActionSuccess(null), 5000);
  };

  useEffect(() => {
    api.get('/exams').then((res) => {
      const list = res.data?.data || [];
      setExams(list);
      if (!selectedExamId && list.length > 0) {
        setSelectedExamId(list[0]._id);
      }
    });
  }, []);

  const fetchResults = async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const [res, analyticsRes] = await Promise.all([
        api.get(`/results/exam/${id}`),
        api.get(`/results/exam/${id}/analytics`).catch(() => ({ data: { data: null } })),
      ]);
      setExamMeta(res.data?.data?.exam);
      setAnalytics(res.data?.data?.analytics);
      setResults(res.data?.data?.results || []);
      setItemAnalytics(analyticsRes.data?.data || null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedExamId) {
      fetchResults(selectedExamId);
    }
  }, [selectedExamId]);

  const handleToggleRelease = async () => {
    if (!selectedExamId) return;
    setIsReleasing(true);
    try {
      const isCurrentlyReleased = results[0]?.isReleased ?? false;
      const res = await api.post(`/results/release/${selectedExamId}`, {
        release: !isCurrentlyReleased,
      });
      setActionSuccess(res.data?.message || 'Results updated.');
      fetchResults(selectedExamId);
      setTimeout(() => setActionSuccess(null), 3000);
    } finally {
      setIsReleasing(false);
    }
  };

  const handleEmailResults = async () => {
    if (!selectedExamId) return;
    setIsEmailing(true);
    try {
      const res = await api.post(`/results/email/${selectedExamId}`);
      setActionSuccess(res.data?.message || 'Email notifications dispatched.');
      setTimeout(() => setActionSuccess(null), 3000);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsEmailing(false);
    }
  };

  const handleSaveGradeForQuestion = async (questionId: string, defaultMarks: number, defaultFeedback = '') => {
    if (!activeGradingResult) return;
    const rawMarks =
      draftMarksMap[questionId] !== undefined ? draftMarksMap[questionId] : defaultMarks;
    const marksToSave = Number.isFinite(Number(rawMarks)) ? Number(rawMarks) : 0;
    const feedbackToSave =
      draftFeedbackMap[questionId] !== undefined ? draftFeedbackMap[questionId] : defaultFeedback;

    setGradingQuestionId(questionId);
    setSavingGrade(true);
    try {
      await api.post(`/results/grade/${activeGradingResult.attemptId}/${questionId}`, {
        marksAwarded: marksToSave,
        feedback: feedbackToSave,
      });
      setActionSuccess('Teacher grade saved & result recalculated!');
      setTimeout(() => setActionSuccess(null), 3000);
      fetchResults(selectedExamId);
      setActiveGradingResult(null);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSavingGrade(false);
    }
  };

  const handleAiGradeQuestion = async (questionId: string) => {
    if (!activeGradingResult) return;
    setAiGradingQId(questionId);
    try {
      const res = await api.post(
        `/results/ai-grade/${activeGradingResult.attemptId}/${questionId}`
      );
      const aiGrade = res.data?.data?.aiGrade;
      if (aiGrade) {
        setDraftMarksMap((prev) => ({ ...prev, [questionId]: aiGrade.marksAwarded }));
        setDraftFeedbackMap((prev) => ({ ...prev, [questionId]: aiGrade.feedback }));
      }
      setActionSuccess(res.data?.message || 'AI rubric grade applied!');
      setTimeout(() => setActionSuccess(null), 3000);
      fetchResults(selectedExamId);
    } catch (err: any) {
      alert(err.message || 'AI grading failed.');
    } finally {
      setAiGradingQId(null);
    }
  };

  const handleBulkAiGradeDescriptive = async () => {
    if (!selectedExamId) return;
    setIsBulkAiGrading(true);
    try {
      const res = await api.post(`/results/exam/${selectedExamId}/ai-grade-descriptive`);
      setActionSuccess(res.data?.message || 'AI descriptive grading completed.');
      setTimeout(() => setActionSuccess(null), 4000);
      fetchResults(selectedExamId);
    } catch (err: any) {
      alert(err.message || 'Bulk AI descriptive grading failed.');
    } finally {
      setIsBulkAiGrading(false);
    }
  };

  const handleOpenAiComparison = async () => {
    setIsComparisonOpen(true);
    if (!selectedExamId) return;
    setComparisonLoading(true);
    try {
      const res = await api.get(`/results/exam/${selectedExamId}/ai-comparison`);
      setComparisonData(res.data?.data || null);
    } catch {
      setComparisonData(null);
    } finally {
      setComparisonLoading(false);
    }
  };

  const handleRun50Benchmark = async () => {
    setComparisonLoading(true);
    try {
      let customAnswers: any[] | undefined = undefined;
      if (showCustomJsonInput && benchmarkCustomJson.trim()) {
        const parsed = JSON.parse(benchmarkCustomJson);
        if (!Array.isArray(parsed)) {
          throw new Error('Custom benchmark JSON must be an array of answer objects.');
        }
        customAnswers = parsed;
      }

      const res = await api.post('/results/ai-benchmark', {
        answers: customAnswers,
        useRemoteAI: false,
      });
      setComparisonData(res.data?.data || null);
    } catch (err: any) {
      alert(err.message || 'Failed to run 50-answer AI comparison benchmark.');
    } finally {
      setComparisonLoading(false);
    }
  };

  // Prepare chart distribution data
  const chartData = [
    { range: '0-20%', count: 0 },
    { range: '21-40%', count: 0 },
    { range: '41-60%', count: 0 },
    { range: '61-80%', count: 0 },
    { range: '81-100%', count: 0 },
  ];

  for (const r of results) {
    const p = r.percentage || 0;
    if (p <= 20) chartData[0].count++;
    else if (p <= 40) chartData[1].count++;
    else if (p <= 60) chartData[2].count++;
    else if (p <= 80) chartData[3].count++;
    else chartData[4].count++;
  }

  const areResultsReleased = results.length > 0 && results[0].isReleased;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-pearl-200">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-midnight-950 tracking-tight">
            {t('teacher.resultsTitle')}
          </h2>
          <p className="text-xs text-midnight-600 mt-1">
            {t('teacher.resultsSub')}
          </p>
        </div>

        {/* Exam Selector Dropdown */}
        <div className="w-full sm:w-72">
          <select
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            className="w-full rounded-lg border border-pearl-300 bg-white px-3 py-2 text-xs font-bold text-midnight-900 focus:border-indigo-brand focus:outline-none"
          >
            {exams.map((ex) => (
              <option key={ex._id} value={ex._id}>
                {ex.title} ({ex.examCode})
              </option>
            ))}
          </select>
        </div>
      </div>

      {actionSuccess && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton count={4} className="h-28" />
      ) : results.length === 0 ? (
        <EmptyState
          title="No Student Submissions Yet"
          description="Share your exam code with students. Submissions will evaluate automatically as students finish."
        />
      ) : (
        <div className="space-y-6">
          {/* Action Ribbon: Release & Email */}
          <Card className="bg-pearl-100 border-pearl-200">
            <CardContent className="pt-4 pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Badge variant={areResultsReleased ? 'success' : 'warning'}>
                  {areResultsReleased ? 'Results Released to Students' : 'Results Hidden from Students'}
                </Badge>
                <span className="text-xs text-midnight-600">
                  {results.length} total student submissions evaluated
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Sparkles className="w-3.5 h-3.5 text-indigo-brand" />}
                  onClick={handleBulkAiGradeDescriptive}
                  isLoading={isBulkAiGrading}
                >
                  {t('teacher.aiGradeDesc')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<BarChart3 className="w-3.5 h-3.5 text-emerald-600" />}
                  onClick={handleOpenAiComparison}
                >
                  {t('teacher.aiVsTeacher')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse" />}
                  onClick={() => setIsMonitoringOpen(true)}
                >
                  {t('teacher.liveProctoring')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Download className="w-3.5 h-3.5 text-indigo-brand" />}
                  onClick={handleExportCsv}
                  isLoading={isExporting}
                >
                  {t('teacher.exportCsv')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />}
                  onClick={handleExportGoogleSheets}
                >
                  {t('teacher.googleSheets')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Printer className="w-3.5 h-3.5 text-midnight-600" />}
                  onClick={() => window.print()}
                >
                  Print Report
                </Button>
                <Button
                  variant={areResultsReleased ? 'outline' : 'primary'}
                  size="sm"
                  onClick={handleToggleRelease}
                  isLoading={isReleasing}
                >
                  {areResultsReleased ? 'Hide / Unrelease Results' : 'Release Results'}
                </Button>
                {areResultsReleased && (
                  <Button
                    variant="electric"
                    size="sm"
                    leftIcon={<Mail className="w-4 h-4" />}
                    onClick={handleEmailResults}
                    isLoading={isEmailing}
                  >
                    Email All
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Metric KPI Cards */}
          {analytics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Card>
                <CardContent className="pt-5 text-center">
                  <span className="text-[11px] font-semibold text-midnight-600 uppercase">
                    Class Average
                  </span>
                  <p className="text-2xl font-extrabold text-indigo-brand mt-1">
                    {analytics.averageScore} / {examMeta?.totalMarks}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="pt-5 text-center">
                  <span className="text-[11px] font-semibold text-midnight-600 uppercase">
                    Pass Percentage
                  </span>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {analytics.passPercentage}%
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="pt-5 text-center">
                  <span className="text-[11px] font-semibold text-midnight-600 uppercase">
                    Highest Mark
                  </span>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {analytics.highestScore}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="pt-5 text-center">
                  <span className="text-[11px] font-semibold text-midnight-600 uppercase">
                    Lowest Mark
                  </span>
                  <p className="text-2xl font-extrabold text-midnight-800 mt-1">
                    {analytics.lowestScore}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Recharts Score Distribution Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Cohort Score Distribution</CardTitle>
              <CardDescription>Number of students across percentage bands</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#4F46E5" radius={[6, 6, 0, 0]} name="Students" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* R3: Per-Question Difficulty & Discrimination Index + Class Topic-Wise Weakness */}
          {itemAnalytics && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Item Analysis Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Target className="w-4 h-4 text-indigo-brand" />
                        {t('teacher.itemAnalysis')}
                      </CardTitle>
                      <CardDescription>
                        Difficulty Index (p) &amp; Kelley 27% Discrimination Index (D)
                      </CardDescription>
                    </div>
                    <Badge variant={itemAnalytics.hasMinimum20Attempts ? 'success' : 'warning'}>
                      {itemAnalytics.totalAttempts} Attempts {itemAnalytics.hasMinimum20Attempts ? '(≥20 Verified)' : '(<20 Preview)'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-pearl-200 text-midnight-600 uppercase font-semibold sticky top-0 bg-white">
                        <tr>
                          <th className="py-2 px-2">Q#</th>
                          <th className="py-2 px-2">Topic</th>
                          <th className="py-2 px-2 text-center">Difficulty (p)</th>
                          <th className="py-2 px-2 text-center">Discrimination (D)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-pearl-100">
                        {(itemAnalytics.itemAnalysis || []).map((item: any) => (
                          <tr key={item.questionId} className="hover:bg-pearl-50">
                            <td className="py-2 px-2 font-mono font-bold text-midnight-900">
                              Q{item.questionNumber}
                            </td>
                            <td className="py-2 px-2 text-midnight-700 max-w-[160px] truncate" title={item.questionText}>
                              {item.topic}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className="font-mono font-bold mr-1.5">{item.difficultyIndex}</span>
                              <Badge
                                variant={
                                  item.difficultyLabel === 'Optimal'
                                    ? 'success'
                                    : item.difficultyLabel === 'Easy'
                                    ? 'info'
                                    : 'danger'
                                }
                                className="text-[9px]"
                              >
                                {item.difficultyLabel}
                              </Badge>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className="font-mono font-bold mr-1.5">{item.discriminationIndex}</span>
                              <Badge
                                variant={
                                  item.discriminationLabel === 'High'
                                    ? 'success'
                                    : item.discriminationLabel === 'Moderate'
                                    ? 'warning'
                                    : 'danger'
                                }
                                className="text-[9px]"
                              >
                                {item.discriminationLabel}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Class & Student Topic-Wise Weakness Report */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <TrendingDown className="w-4 h-4 text-rose-500" />
                    {t('teacher.topicWeakness')}
                  </CardTitle>
                  <CardDescription>
                    Sorted weakest-first across all students in this exam
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {(itemAnalytics.classTopicWeakness || []).map((t: any, idx: number) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-pearl-50 border border-pearl-200 space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-midnight-900">{t.topic}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-midnight-600">
                              {t.weakStudentCount} weak student{t.weakStudentCount === 1 ? '' : 's'}
                            </span>
                            <Badge
                              variant={
                                t.masteryLevel === 'strong'
                                  ? 'success'
                                  : t.masteryLevel === 'moderate'
                                  ? 'warning'
                                  : 'danger'
                              }
                              className="text-[10px]"
                            >
                              {t.accuracyPercent}%
                            </Badge>
                          </div>
                        </div>
                        <div className="w-full bg-pearl-200 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              t.masteryLevel === 'strong'
                                ? 'bg-emerald-500'
                                : t.masteryLevel === 'moderate'
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                            }`}
                            style={{ width: `${t.accuracyPercent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {itemAnalytics.studentTopicWeaknesses?.length > 0 && (
                    <div className="pt-2 border-t border-pearl-200">
                      <span className="text-[11px] font-bold uppercase text-midnight-600 block mb-1.5">
                        Per-Student Weak Topics (&lt;60%)
                      </span>
                      <div className="max-h-28 overflow-y-auto space-y-1 text-[11px]">
                        {itemAnalytics.studentTopicWeaknesses.map((st: any) => (
                          <div
                            key={st.resultId}
                            className="flex items-center justify-between px-2 py-1 rounded bg-white border border-pearl-200"
                          >
                            <span className="font-semibold text-midnight-900 truncate mr-2">
                              {st.studentName} ({st.percentage}%)
                            </span>
                            <span className="text-rose-700 font-medium truncate">
                              {st.weakTopics?.length > 0
                                ? st.weakTopics.map((w: any) => `${w.topic} (${w.accuracyPercent}%)`).join(', ')
                                : 'No weak topics'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Submissions Roster Table */}
          <Card>
            <CardHeader>
              <CardTitle>Student Score Roster</CardTitle>
              <CardDescription>Automated grades, pass/fail status, and manual evaluation links</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-pearl-200 text-midnight-600 uppercase font-semibold text-[11px]">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Roll No</th>
                      <th className="py-3 px-4">Total Score</th>
                      <th className="py-3 px-4">Programming</th>
                      <th className="py-3 px-4">Percentage</th>
                      <th className="py-3 px-4">Result</th>
                      <th className="py-3 px-4">Submitted At</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pearl-100 font-medium">
                    {results.map((res) => (
                      <tr key={res._id} className="hover:bg-pearl-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-midnight-900">{res.studentInfo.name}</p>
                          <p className="text-[11px] text-midnight-600">{res.studentInfo.email}</p>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-midnight-700">
                          {res.studentInfo.rollNo || '—'}
                        </td>
                        <td className="py-3 px-4 font-bold text-indigo-brand">
                          {res.totalScore} / {res.maxScore}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {res.programmingMaxScore && res.programmingMaxScore > 0 ? (
                            <span className="font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                              {res.programmingScore || 0} / {res.programmingMaxScore}
                            </span>
                          ) : (
                            <span className="text-midnight-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-midnight-900">{res.percentage}%</td>
                        <td className="py-3 px-4">
                          <Badge variant={res.isPassed ? 'success' : 'danger'}>
                            {res.isPassed ? 'Passed' : 'Failed'}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-midnight-600">
                          {new Date(res.evaluatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {res.attemptId && (
                              <Button
                                variant="ghost"
                                size="sm"
                                leftIcon={<Activity className="w-3.5 h-3.5 text-indigo-brand" />}
                                onClick={() => {
                                  setSelectedAttemptId(res.attemptId);
                                  setShowThoughtPlayback(true);
                                }}
                                title="Review typing cadence and copy-paste replay scrubber"
                                className="text-xs text-indigo-600 hover:text-indigo-800"
                              >
                                Playback
                              </Button>
                            )}
                            {res.isPassed && (
                              <Button
                                variant="ghost"
                                size="sm"
                                leftIcon={<Award className="w-3.5 h-3.5 text-emerald-600" />}
                                onClick={() =>
                                  downloadCertificatePdf({
                                    studentName: res.studentInfo?.name || 'Candidate',
                                    rollNo: res.studentInfo?.rollNo,
                                    examTitle: examMeta?.title || 'EvalTech Assessment',
                                    score: res.totalScore,
                                    maxScore: res.maxScore,
                                    percentage: res.percentage,
                                    isPassed: true,
                                    evaluatedAt: res.evaluatedAt,
                                    verificationToken: (res as any).portfolioToken,
                                    verificationUrl: (res as any).portfolioToken
                                      ? `${window.location.origin}/verify-credential/${(res as any).portfolioToken}`
                                      : undefined,
                                  })
                                }
                                title="Download Certificate PDF (Passed candidates only)"
                                className="text-xs text-emerald-700 hover:text-emerald-900"
                              >
                                PDF
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                              onClick={() => {
                                setActiveGradingResult(res);
                                const mMap: Record<string, number> = {};
                                const fMap: Record<string, string> = {};
                                (res.questionBreakdown || []).forEach((item) => {
                                  mMap[item.questionId] = item.marksObtained;
                                  fMap[item.questionId] = item.feedback || '';
                                });
                                setDraftMarksMap(mMap);
                                setDraftFeedbackMap(fMap);
                                if (res.questionBreakdown && res.questionBreakdown.length > 0) {
                                  setGradingQuestionId(res.questionBreakdown[0].questionId);
                                  setGradingMarks(res.questionBreakdown[0].marksObtained);
                                  setGradingFeedback(res.questionBreakdown[0].feedback || '');
                                }
                              }}
                            >
                              Inspect / Grade
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Manual Grading / Inspection Modal */}
      {activeGradingResult && (
        <Modal
          isOpen={Boolean(activeGradingResult)}
          onClose={() => setActiveGradingResult(null)}
          title={`Student Inspection: ${activeGradingResult.studentInfo.name}`}
          size="lg"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-pearl-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span>
                  <strong>Total:</strong> {activeGradingResult.totalScore} / {activeGradingResult.maxScore} ({activeGradingResult.percentage}%)
                </span>
                {activeGradingResult.programmingMaxScore && activeGradingResult.programmingMaxScore > 0 ? (
                  <span className="font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                    Prog: {activeGradingResult.programmingScore || 0} / {activeGradingResult.programmingMaxScore}
                  </span>
                ) : null}
              </div>
              <Badge variant={activeGradingResult.isPassed ? 'success' : 'danger'}>
                {activeGradingResult.isPassed ? 'PASSED' : 'NOT PASSED'}
              </Badge>
            </div>

            <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-2">
              {activeGradingResult.questionBreakdown.map((q, idx) => (
                <div key={idx} className="p-3.5 rounded-xl border border-pearl-200 bg-white space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-midnight-900">Q{idx + 1}: {q.questionText}</span>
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
                        <span>Language: {q.programmingLanguage?.toUpperCase() || 'SOURCE CODE'}</span>
                        <span>
                          Verdict: {q.programmingVerdict || (q.isCorrect ? 'Accepted' : 'Wrong Answer')} • Tests: {q.passedTestCasesCount || 0}/{q.totalTestCasesCount || 0}
                        </span>
                      </div>
                      <pre className="p-3 rounded-b-lg bg-midnight-950 text-emerald-300 font-mono text-xs overflow-x-auto border border-midnight-800 max-h-48">
                        <code>{String(q.studentAnswer || '// No code submitted')}</code>
                      </pre>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                      <div className="p-2 rounded bg-pearl-50 border border-pearl-200">
                        <strong className="block text-midnight-700">Student Response:</strong>
                        <span className="font-mono text-midnight-900">
                          {Array.isArray(q.studentAnswer) ? q.studentAnswer.join(', ') : String(q.studentAnswer ?? 'None')}
                        </span>
                      </div>
                      <div className="p-2 rounded bg-emerald-50/60 border border-emerald-200">
                        <strong className="block text-emerald-800">Correct Answer:</strong>
                        <span className="font-mono text-emerald-900">
                          {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(', ') : String(q.correctAnswer)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Manual Mark Override + AI Rubric Grading Form */}
                  <div className="space-y-2 pt-2 border-t border-pearl-100">
                    {(q.questionType === 'short_answer' || q.questionType === 'long_answer') && q.explanation && (
                      <div className="p-2 rounded bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-950">
                        <strong>Rubric / Key Points:</strong> {q.explanation}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-midnight-700">Marks:</span>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={q.maxMarks}
                          className="w-16 rounded border border-pearl-300 px-2 py-1 text-center font-bold"
                          value={draftMarksMap[q.questionId] ?? q.marksObtained}
                          onChange={(e) =>
                            setDraftMarksMap((prev) => ({
                              ...prev,
                              [q.questionId]: Number(e.target.value),
                            }))
                          }
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Feedback / rubric note..."
                        className="flex-1 min-w-[160px] rounded border border-pearl-300 px-2.5 py-1 text-[11px]"
                        value={draftFeedbackMap[q.questionId] ?? q.feedback ?? ''}
                        onChange={(e) =>
                          setDraftFeedbackMap((prev) => ({
                            ...prev,
                            [q.questionId]: e.target.value,
                          }))
                        }
                      />
                      {(q.questionType === 'short_answer' || q.questionType === 'long_answer') && (
                        <Button
                          variant="electric"
                          size="sm"
                          leftIcon={<Sparkles className="w-3.5 h-3.5" />}
                          onClick={() => handleAiGradeQuestion(q.questionId)}
                          isLoading={aiGradingQId === q.questionId}
                        >
                          AI Grade (Rubric)
                        </Button>
                      )}
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          handleSaveGradeForQuestion(q.questionId, q.marksObtained, q.feedback || '')
                        }
                        isLoading={savingGrade && gradingQuestionId === q.questionId}
                      >
                        Update Grade
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-pearl-200">
              <Button variant="outline" onClick={() => setActiveGradingResult(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Live Proctoring Monitor Modal */}
      {isMonitoringOpen && selectedExamId && (
        <LiveExamMonitorModal
          examId={selectedExamId}
          examTitle={examMeta?.title || 'Active Examination'}
          onClose={() => setIsMonitoringOpen(false)}
        />
      )}

      {/* Thought Playback Telemetry Modal */}
      {showThoughtPlayback && selectedAttemptId && (
        <ThoughtPlaybackModal
          isOpen={showThoughtPlayback}
          onClose={() => {
            setShowThoughtPlayback(false);
            setSelectedAttemptId(null);
          }}
          attemptId={selectedAttemptId}
        />
      )}

      {/* AI vs Teacher Marks Calibration Modal (50-Answer Benchmark) */}
      {isComparisonOpen && (
        <Modal
          isOpen={isComparisonOpen}
          onClose={() => setIsComparisonOpen(false)}
          title="AI vs Teacher Grading Calibration (±1 Mark Accuracy)"
          size="xl"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-pearl-100 border border-pearl-200 text-xs">
              <div>
                <p className="font-bold text-midnight-900">
                  Compare AI Rubric Marks vs Teacher Marks
                </p>
                <p className="text-midnight-600">
                  Target: At least 80% of AI-graded descriptive answers within ±1 mark of teacher grading.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCustomJsonInput((v) => !v)}
                >
                  {showCustomJsonInput ? 'Hide Custom JSON' : 'Import 50 Answers JSON'}
                </Button>
                <Button
                  variant="electric"
                  size="sm"
                  leftIcon={<Sparkles className="w-3.5 h-3.5" />}
                  onClick={handleRun50Benchmark}
                  isLoading={comparisonLoading}
                >
                  Run 50-Answer Calibration
                </Button>
              </div>
            </div>

            {showCustomJsonInput && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-midnight-700">
                  Paste JSON Array of answers (questionText, modelAnswer, rubric, studentAnswer, maxMarks, teacherMarks):
                </label>
                <textarea
                  rows={4}
                  value={benchmarkCustomJson}
                  onChange={(e) => setBenchmarkCustomJson(e.target.value)}
                  placeholder='[{"questionText":"...","modelAnswer":"...","rubric":"...","studentAnswer":"...","maxMarks":5,"teacherMarks":4}]'
                  className="w-full rounded-lg border border-pearl-300 p-2 text-[11px] font-mono"
                />
              </div>
            )}

            {comparisonLoading ? (
              <LoadingSkeleton count={3} className="h-20" />
            ) : !comparisonData || comparisonData.totalCompared === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-pearl-300 bg-pearl-50 text-xs text-midnight-600 space-y-2">
                <p className="font-bold text-midnight-900">
                  No exam answers have both AI Marks and Teacher Marks yet.
                </p>
                <p>
                  Run <strong>AI Grade Descriptive</strong> + <strong>Update Grade</strong> on student submissions, or click{' '}
                  <strong>Run 50-Answer Calibration</strong> above to validate the 50-answer dataset immediately.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-pearl-200 bg-white text-center">
                    <span className="text-[10px] font-semibold uppercase text-midnight-500">
                      Total Compared
                    </span>
                    <p className="text-xl font-black text-midnight-950 mt-0.5">
                      {comparisonData.totalCompared}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-pearl-200 bg-white text-center">
                    <span className="text-[10px] font-semibold uppercase text-midnight-500">
                      Within ±1 Mark
                    </span>
                    <p className="text-xl font-black text-indigo-brand mt-0.5">
                      {comparisonData.withinOneMarkCount} / {comparisonData.totalCompared}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-pearl-200 bg-white text-center">
                    <span className="text-[10px] font-semibold uppercase text-midnight-500">
                      Agreement Rate (Target ≥80%)
                    </span>
                    <p
                      className={`text-xl font-black mt-0.5 ${
                        comparisonData.meetsTarget80Percent ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {comparisonData.withinOneMarkPercentage}%{' '}
                      <span className="text-xs font-bold">
                        {comparisonData.meetsTarget80Percent ? '✓ PASS' : 'BELOW 80%'}
                      </span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-pearl-200 bg-white text-center">
                    <span className="text-[10px] font-semibold uppercase text-midnight-500">
                      Mean Abs Error
                    </span>
                    <p className="text-xl font-black text-midnight-800 mt-0.5">
                      ±{comparisonData.meanAbsoluteError}
                    </p>
                  </div>
                </div>

                <div className="max-h-[45vh] overflow-y-auto border border-pearl-200 rounded-xl">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-pearl-100 sticky top-0 text-midnight-700 font-bold">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">Question & Student Answer</th>
                        <th className="py-2 px-3 text-center">Teacher</th>
                        <th className="py-2 px-3 text-center">AI</th>
                        <th className="py-2 px-3 text-center">Diff</th>
                        <th className="py-2 px-3 text-center">±1 Mark</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-pearl-100 bg-white">
                      {(comparisonData.items || []).map((row: any, idx: number) => (
                        <tr key={row.id || idx} className="hover:bg-pearl-50">
                          <td className="py-2 px-3 font-mono font-bold text-midnight-500">
                            {row.index || idx + 1}
                          </td>
                          <td className="py-2 px-3 max-w-md">
                            <p className="font-bold text-midnight-900 line-clamp-1">
                              {row.questionText}
                            </p>
                            <p className="text-midnight-600 line-clamp-2">{row.studentAnswer}</p>
                          </td>
                          <td className="py-2 px-3 text-center font-bold text-midnight-900">
                            {row.teacherMarks} / {row.maxMarks}
                          </td>
                          <td className="py-2 px-3 text-center font-bold text-indigo-brand">
                            {row.aiMarks} / {row.maxMarks}
                          </td>
                          <td className="py-2 px-3 text-center font-mono">
                            {row.difference}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <Badge variant={row.withinOneMark ? 'success' : 'danger'}>
                              {row.withinOneMark ? 'Within ±1' : 'Outside ±1'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="flex justify-end pt-2 border-t border-pearl-200">
              <Button variant="outline" onClick={() => setIsComparisonOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

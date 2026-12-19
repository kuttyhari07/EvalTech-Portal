import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import {
  ArrowRight,
  Lock,
  Mail,
  AlertCircle,
  UserCheck,
  BookOpen,
  Info,
} from 'lucide-react';

export const Login: React.FC = () => {
  const { login, studentLogin, user } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [activePortal, setActivePortal] = useState<'staff' | 'student'>('staff');
  const [email, setEmail] = useState('');
  const [studentUsername, setStudentUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // If already logged in, redirect to appropriate role portal
  React.useEffect(() => {
    if (user) {
      if (user.role === 'super_admin') navigate('/admin');
      else if (user.role === 'org_admin') navigate('/org');
      else if (user.role === 'student') navigate('/student/dashboard');
      else navigate('/staff');
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (activePortal === 'student') {
        await studentLogin({ username: studentUsername, password });
        navigate('/student/dashboard');
      } else {
        await login({ email: email.trim(), password: password.trim() });
      }
    } catch (err: any) {
      setError(err.message || 'Failed to sign in. Please check your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-pearl-50 flex flex-col justify-center py-6 sm:py-12 px-3 sm:px-6 lg:px-8 selection:bg-indigo-brand selection:text-white overflow-x-hidden">
      <div className="flex justify-center mb-4">
        <LanguageSwitcher showGuideButton />
      </div>
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link to="/" className="inline-flex items-center gap-2.5 mb-4 group">
          <img src="/logo.png" alt="EvalTech" className="w-14 h-14 rounded-full object-cover shadow-md ring-2 ring-indigo-500/30 group-hover:scale-105 transition-transform" />
          <span className="text-2xl font-extrabold text-midnight-950 tracking-tight">
            Eval<span className="text-indigo-brand">Tech</span>
          </span>
        </Link>
        <h2 className="text-2xl font-extrabold text-midnight-900 tracking-tight">
          {t('auth.signInTitle')}
        </h2>
        <p className="text-xs text-midnight-600 mt-1">
          {t('auth.signInSubtitle')}
        </p>

        {/* Portal Switcher Tabs */}
        <div className="mt-4 p-1 bg-pearl-200/70 rounded-xl grid grid-cols-2 gap-1 max-w-xs mx-auto border border-pearl-300">
          <button
            type="button"
            onClick={() => {
              setActivePortal('staff');
              setError(null);
            }}
            className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              activePortal === 'staff'
                ? 'bg-white text-indigo-brand shadow-sm'
                : 'text-midnight-600 hover:text-midnight-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            {t('auth.teacherTab')}
          </button>
          <button
            type="button"
            onClick={() => {
              setActivePortal('student');
              setError(null);
            }}
            className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              activePortal === 'student'
                ? 'bg-white text-indigo-brand shadow-sm'
                : 'text-midnight-600 hover:text-midnight-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {t('auth.studentTab')}
          </button>
        </div>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-1 sm:px-4">
        <Card className="shadow-xl border-pearl-200">
          <CardContent className="pt-6">
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs font-medium text-rose-700 animate-fadeIn">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Portal Badge Banner */}
            <div className="mb-4 p-3 rounded-xl bg-pearl-100/80 border border-pearl-200 flex items-center justify-between text-xs font-semibold text-midnight-800 gap-2">
              <span className="flex items-center gap-1.5 min-w-0">
                {activePortal === 'student' ? (
                  <>
                    <BookOpen className="w-4 h-4 text-indigo-brand shrink-0" />
                    <strong className="truncate">{t('auth.studentPortalLabel')}</strong>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <strong className="truncate">{t('auth.teacherPortalLabel')}</strong>
                  </>
                )}
              </span>
              <span className="text-[10px] font-mono uppercase bg-white px-2 py-0.5 rounded border border-pearl-300 shrink-0">
                {activePortal}
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {activePortal === 'student' ? (
                <>
                  <Input
                    label={t('auth.studentIdLabel')}
                    placeholder="e.g. 21CS042 or student@college.edu"
                    required
                    value={studentUsername}
                    onChange={(e) => setStudentUsername(e.target.value)}
                    leftIcon={<BookOpen className="w-4 h-4" />}
                    helperText="Enter the Roll Number assigned by your teacher"
                  />

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-midnight-700">
                      {t('auth.passwordLabel')}
                    </label>
                    <Input
                      type="password"
                      placeholder="••••••••"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      leftIcon={<Lock className="w-4 h-4" />}
                    />
                    <div className="flex items-center gap-1 text-[11px] text-midnight-500 pt-0.5">
                      <Info className="w-3.5 h-3.5 text-indigo-brand shrink-0" />
                      <span>Default initial password is <strong>Test@123</strong></span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <Input
                    label={t('auth.emailLabel')}
                    type="email"
                    placeholder="name@institution.edu"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    leftIcon={<Mail className="w-4 h-4" />}
                  />

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-midnight-700">
                        {t('auth.passwordLabel')}
                      </label>
                      <Link
                        to="/forgot-password"
                        className="text-xs text-indigo-brand hover:underline font-medium"
                      >
                        {t('auth.forgotPassword')}
                      </Link>
                    </div>
                    <Input
                      type="password"
                      placeholder="••••••••"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      leftIcon={<Lock className="w-4 h-4" />}
                    />
                  </div>
                </>
              )}

              <Button
                type="submit"
                variant="primary"
                className="w-full mt-2"
                isLoading={isLoading}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                {t('auth.signInBtn')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {activePortal === 'staff' && (
          <p className="text-center text-xs text-midnight-600 mt-6">
            {t('auth.noAccount')}{' '}
            <Link to="/register" className="font-bold text-indigo-brand hover:underline">
              {t('auth.createWorkspace')}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
};

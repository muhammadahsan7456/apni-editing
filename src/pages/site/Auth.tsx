import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Info, Loader2 } from 'lucide-react';
import { Logo } from '../../components/ui/Logo';
import { Button, LinkButton } from '../../components/ui/Button';
import { useAuth } from '../../stores/authStore';
import { api } from '../../services/api';
import { toast } from '../../components/ui/toastStore';

function AuthShell({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const nav = useNavigate();
  const { login, register } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'form' | 'verify' | 'reset'>('form');
  const [devHint, setDevHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLogin = mode === 'login';
  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot';

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isLogin) {
        await login(email, password);
        toast.success('Signed in');
        nav('/app');
      } else if (isRegister) {
        const res = await register(email, password, displayName);
        if (res.devVerificationToken) {
          setToken(res.devVerificationToken);
          setDevHint(res.devVerificationToken);
        }
        setStep('verify');
        toast.success('Account created');
      } else if (isForgot) {
        const res = await api.forgotPassword(email);
        if (res.devResetToken) {
          setToken(res.devResetToken);
          setDevHint(res.devResetToken);
        }
        setStep('reset');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const submitVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.verifyEmail(token);
      toast.success('Email verified. You can sign in now.');
      nav('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.resetPassword({ token, newPassword });
      toast.success('Password updated. Please sign in.');
      nav('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 py-16">
      <div className="rounded-2xl border border-ink-200 bg-white p-8 dark:border-ink-800 dark:bg-ink-900">
        <Logo className="mb-6" />
        <h1 className="text-2xl font-bold">
          {step === 'verify' ? 'Verify your email' : step === 'reset' ? 'Set a new password' : isLogin ? 'Log in' : isRegister ? 'Create your account' : 'Reset password'}
        </h1>
        <p className="mt-1 text-sm text-ink-500">
          {step === 'verify'
            ? 'Enter the verification token to activate your email.'
            : step === 'reset'
              ? 'Enter your reset token and choose a new password.'
              : 'Optional cloud account for syncing projects across devices.'}
        </p>

        {error && <p role="alert" className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400">{error}</p>}
        {devHint && (
          <p className="mt-4 rounded-lg border border-lagoon-400/30 bg-lagoon-400/10 p-3 text-xs text-ink-200">
            <CheckCircle2 size={14} className="mr-1 inline text-lagoon-400" />
            Dev token pre-filled: <code className="break-all font-mono">{devHint}</code>
          </p>
        )}

        {step === 'form' && (
          <form onSubmit={submitForm} className="mt-5 space-y-3">
            {isRegister && (
              <label className="block text-xs">
                <span className="mb-1 block text-ink-400">Display name</span>
                <input className="field w-full" required minLength={1} maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" />
              </label>
            )}
            <label className="block text-xs">
              <span className="mb-1 block text-ink-400">Email</span>
              <input type="email" className="field w-full" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            {!isForgot && (
              <label className="block text-xs">
                <span className="mb-1 block text-ink-400">Password</span>
                <input type="password" className="field w-full" required minLength={isRegister ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              </label>
            )}
            <Button type="submit" variant="primary" className="mt-2 w-full" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />}
              {isLogin ? 'Log in' : isRegister ? 'Create account' : 'Send reset token'}
            </Button>
          </form>
        )}

        {step === 'verify' && (
          <form onSubmit={submitVerify} className="mt-5 space-y-3">
            <label className="block text-xs">
              <span className="mb-1 block text-ink-400">Verification token</span>
              <input className="field w-full font-mono text-xs" required value={token} onChange={(e) => setToken(e.target.value)} />
            </label>
            <Button type="submit" variant="primary" className="w-full" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />} Verify email
            </Button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={submitReset} className="mt-5 space-y-3">
            <label className="block text-xs">
              <span className="mb-1 block text-ink-400">Reset token</span>
              <input className="field w-full font-mono text-xs" required value={token} onChange={(e) => setToken(e.target.value)} />
            </label>
            <label className="block text-xs">
              <span className="mb-1 block text-ink-400">New password (min 8 chars)</span>
              <input type="password" className="field w-full" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </label>
            <Button type="submit" variant="primary" className="w-full" disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />} Update password
            </Button>
          </form>
        )}

        <div className="mt-5 flex gap-2 rounded-xl border border-saffron-400/30 bg-saffron-400/5 p-3 text-xs text-ink-600 dark:text-ink-300">
          <Info size={15} className="mt-0.5 shrink-0 text-saffron-400" />
          Local editing works completely offline without signing in.
        </div>
        <LinkButton to="/app" className="mt-3 w-full">Continue without an account</LinkButton>

        <div className="mt-5 space-y-1.5 text-center text-sm text-ink-500">
          {isLogin && (
            <>
              <p><Link className="text-ember-500" to="/forgot-password">Forgot password?</Link></p>
              <p>New here? <Link className="text-ember-500" to="/register">Create an account</Link></p>
            </>
          )}
          {isRegister && <p>Have an account? <Link className="text-ember-500" to="/login">Log in</Link></p>}
          {isForgot && <p><Link className="text-ember-500" to="/login">Back to log in</Link></p>}
        </div>
      </div>
    </div>
  );
}

export const Login = () => <AuthShell mode="login" />;
export const Register = () => <AuthShell mode="register" />;
export const ForgotPassword = () => <AuthShell mode="forgot" />;

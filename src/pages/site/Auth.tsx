import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { Logo } from '../../components/ui/Logo';
import { LinkButton } from '../../components/ui/Button';

function AuthShell({ mode }: { mode: 'login' | 'register' }) {
  const isLogin = mode === 'login';
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5 py-16">
      <div className="rounded-2xl border border-ink-200 bg-white p-8 dark:border-ink-800 dark:bg-ink-900">
        <Logo className="mb-6" />
        <h1 className="text-2xl font-bold">{isLogin ? 'Log in' : 'Create your account'}</h1>
        <div className="mt-4 flex gap-2 rounded-xl border border-saffron-400/30 bg-saffron-400/5 p-3 text-sm text-ink-600 dark:text-ink-300">
          <Info size={16} className="mt-0.5 shrink-0 text-saffron-400" />
          Accounts are coming soon with cloud sync. You don't need one: the editor works fully without signing in.
        </div>
        <form className="mt-6 space-y-4" onSubmit={(e) => e.preventDefault()} aria-describedby="auth-off">
          {!isLogin && <div><label className="label" htmlFor="a-name">Name</label><input id="a-name" className="field" disabled /></div>}
          <div><label className="label" htmlFor="a-email">Email</label><input id="a-email" type="email" className="field" disabled /></div>
          <div><label className="label" htmlFor="a-pass">Password</label><input id="a-pass" type="password" className="field" disabled /></div>
          <button disabled id="auth-off" className="h-10 w-full rounded-lg bg-ink-200 text-sm text-ink-400 dark:bg-ink-800">{isLogin ? 'Log in' : 'Sign up'} (not available yet)</button>
        </form>
        <LinkButton to="/app" variant="primary" className="mt-4 w-full">Continue without an account</LinkButton>
        <p className="mt-6 text-center text-sm text-ink-500">
          {isLogin ? <>New here? <Link className="text-ember-500" to="/register">Create an account</Link></> : <>Have an account? <Link className="text-ember-500" to="/login">Log in</Link></>}
        </p>
      </div>
    </div>
  );
}

export const Login = () => <AuthShell mode="login" />;
export const Register = () => <AuthShell mode="register" />;

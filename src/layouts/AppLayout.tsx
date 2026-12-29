import { Link, NavLink, Outlet } from 'react-router-dom';
import { FolderOpen, Home, Settings, Plus, ShieldCheck, UserCheck } from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import { useApplyTheme } from '../hooks/useTheme';
import { CompatibilityBanner } from '../features/settings/CompatibilityBanner';
import { useAuth } from '../stores/authStore';
import { useEffect } from 'react';

const items = [
  { to: '/app', label: 'Home', icon: Home, end: true },
  { to: '/app/projects', label: 'Projects', icon: FolderOpen },
  { to: '/app/new', label: 'New project', icon: Plus },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

/** App shell: sidebar on desktop, top bar + bottom tab bar on phones. */
export default function AppLayout() {
  useApplyTheme();
  const { user, init } = useAuth();
  useEffect(() => {
    const resume = () => void init();
    resume();
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [init]);
  return (
    <div className="flex min-h-[100dvh] flex-col md:flex-row">
      <aside className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between border-b border-ink-200 bg-ink-50/95 px-4 backdrop-blur md:h-screen md:w-56 md:flex-col md:items-stretch md:justify-start md:border-b-0 md:border-r md:bg-transparent md:px-2.5 md:py-4 dark:border-ink-800 dark:bg-ink-950/95 md:dark:bg-ink-900">
        <Link to="/" className="md:mb-6 md:px-2" aria-label="Apni Editing home"><Logo /></Link>
        <nav className="hidden flex-col gap-0.5 md:flex" aria-label="App">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors ${isActive ? 'bg-ink-200 text-ink-900 dark:bg-ink-800 dark:text-white' : 'text-ink-500 hover:bg-ink-100 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-ink-850 dark:hover:text-ink-100'}`}>
              <Icon size={16} />{label}
            </NavLink>
          ))}
        </nav>
        <Link to="/app/new" className="grid h-9 w-9 place-items-center rounded-md bg-ember-500 text-white md:hidden" aria-label="New project"><Plus size={18} /></Link>
        <div className="mt-auto hidden space-y-2 md:block">
          <Link to={user ? '/app/settings' : '/login'} className="flex items-center gap-2 rounded-md border border-ink-200 px-2.5 py-2 text-xs font-medium text-ink-600 transition-colors hover:bg-ink-100 dark:border-ink-800 dark:text-ink-300 dark:hover:bg-ink-850">
            <UserCheck size={14} className={user ? 'text-lagoon-400' : 'text-ink-400'} />
            <span className="truncate">{user ? (user.profile?.displayName ?? user.email) : 'Sign in (optional)'}</span>
          </Link>
          <div className="flex items-start gap-2 rounded-md px-2.5 py-1 text-[11px] leading-snug text-ink-500 dark:text-ink-400">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-lagoon-400" />
            Media and projects stay in this browser. Nothing is uploaded.
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-24 pt-5 sm:px-6 md:px-10 md:pb-10 md:pt-8">
        <CompatibilityBanner />
        <Outlet />
      </main>
      <nav aria-label="App" className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-ink-200 bg-ink-50/95 backdrop-blur md:hidden dark:border-ink-800 dark:bg-ink-900/95">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => `flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${isActive ? 'text-ember-500' : 'text-ink-500 dark:text-ink-400'}`}>
            <Icon size={19} />{label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

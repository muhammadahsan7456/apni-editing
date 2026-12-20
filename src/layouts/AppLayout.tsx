import { Link, NavLink, Outlet } from 'react-router-dom';
import { FolderOpen, LayoutDashboard, Settings, Plus, Sparkles } from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import { useApplyTheme } from '../hooks/useTheme';
import { CompatibilityBanner } from '../features/settings/CompatibilityBanner';

const items = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/projects', label: 'Projects', icon: FolderOpen },
  { to: '/app/new', label: 'New project', icon: Plus },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

export default function AppLayout() {
  useApplyTheme();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 items-center justify-between border-b border-ink-200 px-4 py-3 md:h-screen md:w-60 md:flex-col md:items-stretch md:justify-start md:border-b-0 md:border-r md:px-3 md:py-5 dark:border-ink-800 md:sticky md:top-0">
        <Link to="/" className="md:mb-8 md:px-2"><Logo /></Link>
        <nav className="flex gap-1 md:flex-col" aria-label="App">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} title={label}
              className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-ember-500/10 text-ember-500' : 'text-ink-500 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-850'}`}>
              <Icon size={18} /><span className="hidden md:inline">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden rounded-xl border border-ink-200 p-3 text-xs text-ink-500 md:block dark:border-ink-800 dark:text-ink-400">
          <Sparkles size={14} className="mb-1 text-saffron-400" />
          Everything you edit is stored only in this browser. Export to keep a copy.
        </div>
      </aside>
      <main className="flex-1 px-5 py-6 md:px-10 md:py-10">
        <CompatibilityBanner />
        <Outlet />
      </main>
    </div>
  );
}

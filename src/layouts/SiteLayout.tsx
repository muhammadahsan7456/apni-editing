import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import { LinkButton } from '../components/ui/Button';
import { useApplyTheme } from '../hooks/useTheme';

const YEAR = new Date().getFullYear();
const NAV = [
  { to: '/features', label: 'Features' },
  { to: '/ai-tools', label: 'AI Tools' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
  { to: '/help', label: 'Help' },
];

export default function SiteLayout() {
  useApplyTheme();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const [lastPath, setLastPath] = useState(loc.pathname);
  if (lastPath !== loc.pathname) { setLastPath(loc.pathname); setOpen(false); }
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-ink-200/60 bg-ink-50/80 backdrop-blur-lg dark:border-ink-800/60 dark:bg-ink-950/75">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link to="/" aria-label="Apni Editing home"><Logo /></Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm transition ${isActive ? 'text-ember-500' : 'text-ink-500 hover:text-ink-900 dark:text-ink-300 dark:hover:text-white'}`}>{n.label}</NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            <LinkButton to="/login" variant="ghost" size="sm">Log in</LinkButton>
            <LinkButton to="/app" variant="primary" size="sm">Open editor</LinkButton>
          </div>
          <button className="rounded-lg p-2 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>{open ? <X /> : <Menu />}</button>
        </div>
        {open && (
          <nav className="border-t border-ink-200 px-5 py-3 md:hidden dark:border-ink-800" aria-label="Mobile">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} className="block rounded-lg px-2 py-3 text-base">{n.label}</NavLink>)}
            <div className="mt-2 flex gap-2">
              <LinkButton to="/login" className="flex-1">Log in</LinkButton>
              <LinkButton to="/app" variant="primary" className="flex-1">Open editor</LinkButton>
            </div>
          </nav>
        )}
      </header>
      <main><Outlet /></main>
      <footer className="mt-24 border-t border-ink-200 dark:border-ink-800">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:grid-cols-2 md:grid-cols-4">
          <div className="space-y-3">
            <Logo />
            <p className="text-sm text-ink-500 dark:text-ink-400">A local-first video editor that runs in your browser. Your media stays on your device.</p>
          </div>
          <FooterCol title="Product" links={[['/features', 'Features'], ['/ai-tools', 'AI Tools'], ['/pricing', 'Pricing'], ['/app', 'Open editor']]} />
          <FooterCol title="Company" links={[['/about', 'About'], ['/contact', 'Contact'], ['/help', 'Help & FAQ']]} />
          <FooterCol title="Legal" links={[['/privacy', 'Privacy Policy'], ['/terms', 'Terms & Conditions']]} />
        </div>
        <div className="border-t border-ink-200 py-5 text-center text-xs text-ink-400 dark:border-ink-800">
          © {YEAR} Apni Editing. Made in Pakistan.
        </div>
      </footer>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      <ul className="space-y-2 text-sm text-ink-500 dark:text-ink-400">
        {links.map(([to, l]) => <li key={to}><Link to={to} className="hover:text-ember-500">{l}</Link></li>)}
      </ul>
    </div>
  );
}

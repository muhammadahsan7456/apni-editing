import { lazy as reactLazy, Suspense, type ComponentType } from 'react';
import { createBrowserRouter, RouterProvider, Navigate, useRouteError } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import SiteLayout from '../layouts/SiteLayout';
import Home from '../pages/site/Home';
import { Toaster } from '../components/ui/Toast';

/**
 * Lazy route chunks with recovery: a chunk that fails to load (flaky network, or an old tab
 * after an update) is retried once, then the page reloads once to fetch fresh files.
 */
const RELOAD_KEY = 'apni-chunk-reload';
function lazy<T extends ComponentType<object>>(load: () => Promise<{ default: T }>) {
  return reactLazy(async () => {
    try { return await load(); } catch { /* retry below */ }
    await new Promise((r) => setTimeout(r, 400));
    try { return await load(); } catch (e) {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last > 30_000) { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); location.reload(); await new Promise(() => {}); }
      throw e;
    }
  });
}

function RouteError() {
  const err = useRouteError();
  const msg = err instanceof Error ? err.message : typeof err === 'object' && err && 'statusText' in err ? String((err as { statusText: string }).statusText) : 'Something went wrong.';
  const chunk = /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(msg);
  if (err instanceof Error) console.error(err);
  return (
    <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-base font-semibold">{chunk ? 'Part of the app could not be loaded' : 'Something went wrong'}</p>
      <p className="max-w-md text-sm text-ink-500">{chunk ? 'Check your connection and reload. A new version may have been published.' : 'The screen hit an unexpected error.'} Your projects are stored in this browser and autosave keeps your latest edits.</p>
      {!chunk && <p className="max-w-md break-words font-mono text-[11px] text-ink-500">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn-primary h-9 px-4 text-sm" onClick={() => location.reload()}>Reload</button>
        <a className="btn-secondary h-9 px-4 text-sm" href="/app">Back to projects</a>
      </div>
    </div>
  );
}

const Features = lazy(() => import('../pages/site/Features'));
const AiTools = lazy(() => import('../pages/site/AiTools'));
const Pricing = lazy(() => import('../pages/site/Pricing'));
const About = lazy(() => import('../pages/site/About'));
const Help = lazy(() => import('../pages/site/Help'));
const Contact = lazy(() => import('../pages/site/Contact'));
const Privacy = lazy(() => import('../pages/site/Legal').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('../pages/site/Legal').then((m) => ({ default: m.Terms })));
const Login = lazy(() => import('../pages/site/Auth').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('../pages/site/Auth').then((m) => ({ default: m.Register })));
const ForgotPassword = lazy(() => import('../pages/site/Auth').then((m) => ({ default: m.ForgotPassword })));
const NotFound = lazy(() => import('../pages/site/NotFound'));
const AppLayout = lazy(() => import('../layouts/AppLayout'));
const Dashboard = lazy(() => import('../pages/app/Dashboard'));
const Projects = lazy(() => import('../pages/app/Projects'));
const NewProject = lazy(() => import('../pages/app/NewProject'));
const Settings = lazy(() => import('../pages/app/Settings'));
const Editor = lazy(() => import('../pages/app/Editor'));

const Fallback = () => <div className="flex min-h-[50vh] items-center justify-center text-ink-400"><Loader2 className="animate-spin" /></div>;
const S = (el: React.ReactNode) => <Suspense fallback={<Fallback />}>{el}</Suspense>;

const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/features', element: S(<Features />) },
      { path: '/ai-tools', element: S(<AiTools />) },
      { path: '/pricing', element: S(<Pricing />) },
      { path: '/about', element: S(<About />) },
      { path: '/help', element: S(<Help />) },
      { path: '/faq', element: <Navigate to="/help" replace /> },
      { path: '/contact', element: S(<Contact />) },
      { path: '/privacy', element: S(<Privacy />) },
      { path: '/terms', element: S(<Terms />) },
      { path: '/login', element: S(<Login />) },
      { path: '/register', element: S(<Register />) },
      { path: '/forgot-password', element: S(<ForgotPassword />) },
      { path: '*', element: S(<NotFound />) },
    ],
  },
  {
    path: '/app',
    element: S(<AppLayout />),
    errorElement: <RouteError />,
    children: [
      { index: true, element: S(<Dashboard />) },
      { path: 'projects', element: S(<Projects />) },
      { path: 'new', element: S(<NewProject />) },
      { path: 'settings', element: S(<Settings />) },
    ],
  },
  { path: '/app/editor/:id', element: S(<Editor />), errorElement: <RouteError /> },
]);

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>
  );
}

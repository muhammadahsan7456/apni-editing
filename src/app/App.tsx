import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import SiteLayout from '../layouts/SiteLayout';
import Home from '../pages/site/Home';
import { Toaster } from '../components/ui/Toast';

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
      { path: '*', element: S(<NotFound />) },
    ],
  },
  {
    path: '/app',
    element: S(<AppLayout />),
    children: [
      { index: true, element: S(<Dashboard />) },
      { path: 'projects', element: S(<Projects />) },
      { path: 'new', element: S(<NewProject />) },
      { path: 'settings', element: S(<Settings />) },
    ],
  },
  { path: '/app/editor/:id', element: S(<Editor />) },
]);

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>
  );
}

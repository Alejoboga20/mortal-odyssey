import { lazy, Suspense } from 'react';

import { ErrorBoundary } from '../components/ErrorBoundary.tsx';

const ControllersPage = lazy(() => import('../components/controllers/ControllersPage.tsx'));

// `import.meta.env.DEV` is replaced at build time, so production bundles contain
// neither the diagnostics page nor its dependencies.
const DiagnosticsPage = import.meta.env.DEV
  ? lazy(() => import('../components/diagnostics/DiagnosticsPage.tsx'))
  : null;

// Two pages do not justify a router yet.
function Page() {
  if (window.location.pathname === '/controllers') return <ControllersPage />;
  if (DiagnosticsPage) return <DiagnosticsPage />;
  return (
    <>
      <p>Mortal Odyssey is in its technical foundation phase. There is nothing to play yet.</p>
      <a href="/controllers" className="underline">
        Check controllers
      </a>
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary fallback={<p role="alert">Something went wrong. Reload the page.</p>}>
      <Suspense fallback={<p>Loading…</p>}>
        <Page />
      </Suspense>
    </ErrorBoundary>
  );
}

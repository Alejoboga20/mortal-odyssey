import { lazy, Suspense } from 'react';

import { ErrorBoundary } from '../components/ErrorBoundary.tsx';

// `import.meta.env.DEV` is replaced at build time, so production bundles contain
// neither the diagnostics pages nor their dependencies.
const DiagnosticsPage = import.meta.env.DEV
  ? lazy(() =>
      window.location.pathname === '/diagnostics/input'
        ? import('../components/diagnostics/input/InputDiagnosticsPage.tsx')
        : import('../components/diagnostics/DiagnosticsPage.tsx'),
    )
  : null;

export function App() {
  return (
    <ErrorBoundary fallback={<p role="alert">Something went wrong. Reload the page.</p>}>
      {DiagnosticsPage ? (
        <Suspense fallback={<p>Loading…</p>}>
          <DiagnosticsPage />
        </Suspense>
      ) : (
        <p>Mortal Odyssey is in its technical foundation phase. There is nothing to play yet.</p>
      )}
    </ErrorBoundary>
  );
}

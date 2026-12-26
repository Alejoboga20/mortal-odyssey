import { lazy, Suspense } from 'react';

import { PageLink } from '../components/PageLink.tsx';
import { usePathname } from '../hooks/use-pathname.ts';
import { ApplicationShell } from './shell/ApplicationShell.tsx';
import { RenderingSurface } from './shell/RenderingSurface.tsx';

const ControllersPage = lazy(() => import('../components/controllers/ControllersPage.tsx'));

// `import.meta.env.DEV` is replaced at build time, so production bundles contain
// neither the diagnostics page nor its dependencies.
const diagnostics = import.meta.env.DEV
  ? {
      Page: lazy(() => import('../components/diagnostics/DiagnosticsPage.tsx')),
      Scene: lazy(() => import('../scenes/diagnostics/DiagnosticScene.tsx')),
    }
  : null;

// Two pages do not justify a router yet.
function currentScreen(pathname: string) {
  if (pathname === '/controllers') return { ui: <ControllersPage /> };
  if (diagnostics) {
    return {
      ui: <diagnostics.Page />,
      surface: (
        <RenderingSurface>
          <diagnostics.Scene />
        </RenderingSurface>
      ),
    };
  }
  return {
    ui: (
      <main className="flex flex-col gap-3 p-6">
        <p>Mortal Odyssey is in its technical foundation phase. There is nothing to play yet.</p>
        <PageLink to="/controllers">Check controllers</PageLink>
      </main>
    ),
  };
}

export function App() {
  const { ui, surface } = currentScreen(usePathname());
  return (
    <ApplicationShell surface={surface}>
      <Suspense fallback={<p className="p-6">Loading…</p>}>{ui}</Suspense>
    </ApplicationShell>
  );
}

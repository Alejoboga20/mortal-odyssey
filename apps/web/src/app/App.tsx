import { lazy, Suspense } from 'react';

import { PageLink } from '../components/PageLink.tsx';
import { usePathname } from '../hooks/use-pathname.ts';
import { ApplicationShell } from './shell/ApplicationShell.tsx';
import { RenderingSurface } from './shell/RenderingSurface.tsx';

const ControllersPage = lazy(() => import('../components/controllers/ControllersPage.tsx'));

// `import.meta.env.DEV` is replaced at build time, so production bundles contain
// neither these pages nor their dependencies.
const diagnostics = import.meta.env.DEV
  ? {
      Page: lazy(() => import('../components/diagnostics/DiagnosticsPage.tsx')),
      Scene: lazy(() => import('../scenes/diagnostics/DiagnosticScene.tsx')),
      StudioPage: lazy(() => import('../components/asset-studio/AssetStudioPage.tsx')),
      StudioSurface: lazy(() => import('../components/asset-studio/AssetStudioSurface.tsx')),
      BoardPage: lazy(() => import('../diagnostics/board/BoardSandboxPage.tsx')),
      BoardSurface: lazy(() => import('../diagnostics/board/BoardSandboxSurface.tsx')),
      GameplayPage: lazy(() => import('../diagnostics/gameplay/GameplayPage.tsx')),
      GameplaySurface: lazy(() => import('../diagnostics/gameplay/GameplaySurface.tsx')),
      ArtPage: lazy(() => import('../diagnostics/art-review/ArtReviewPage.tsx')),
      ArtSurface: lazy(() => import('../diagnostics/art-review/ArtReviewSurface.tsx')),
      ForestPage: lazy(() => import('../diagnostics/forest-review/ForestReviewPage.tsx')),
      ForestSurface: lazy(() => import('../diagnostics/forest-review/ForestReviewSurface.tsx')),
      PhilosopherPage: lazy(
        () => import('../diagnostics/philosopher-review/PhilosopherReviewPage.tsx'),
      ),
      PhilosopherSurface: lazy(
        () => import('../diagnostics/philosopher-review/PhilosopherReviewSurface.tsx'),
      ),
      TemplePage: lazy(() => import('../diagnostics/temple-review/TempleReviewPage.tsx')),
      TempleSurface: lazy(() => import('../diagnostics/temple-review/TempleReviewSurface.tsx')),
      CreaturePage: lazy(() => import('../diagnostics/creature-review/CreatureReviewPage.tsx')),
      CreatureSurface: lazy(
        () => import('../diagnostics/creature-review/CreatureReviewSurface.tsx'),
      ),
      UiPage: lazy(() => import('../diagnostics/ui-foundation/UiFoundationPage.tsx')),
      GoldenPage: lazy(() => import('../diagnostics/golden-scene/GoldenScenePage.tsx')),
      GoldenSurface: lazy(() => import('../diagnostics/golden-scene/GoldenSceneSurface.tsx')),
    }
  : null;

// A few pages do not justify a router yet.
function currentScreen(pathname: string) {
  if (pathname === '/controllers') return { ui: <ControllersPage /> };
  // Not /assets, where the files themselves are served.
  if (diagnostics && pathname === '/asset-studio') {
    return {
      ui: <diagnostics.StudioPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.StudioSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/board-sandbox') {
    return {
      ui: <diagnostics.BoardPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.BoardSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/ui-foundation') return { ui: <diagnostics.UiPage /> };
  if (diagnostics && pathname === '/gameplay-sandbox') {
    return {
      ui: <diagnostics.GameplayPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.GameplaySurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/golden-scene') {
    return {
      ui: <diagnostics.GoldenPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.GoldenSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/creature-review') {
    return {
      ui: <diagnostics.CreaturePage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.CreatureSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/art-review') {
    return {
      ui: <diagnostics.ArtPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.ArtSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/forest-review') {
    return {
      ui: <diagnostics.ForestPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.ForestSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/philosopher-review') {
    return {
      ui: <diagnostics.PhilosopherPage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.PhilosopherSurface />
        </Suspense>
      ),
    };
  }
  if (diagnostics && pathname === '/temple-review') {
    return {
      ui: <diagnostics.TemplePage />,
      surface: (
        <Suspense fallback={null}>
          <diagnostics.TempleSurface />
        </Suspense>
      ),
    };
  }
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

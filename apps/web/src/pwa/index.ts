/**
 * Installation and updates of the web application. There is deliberately no service worker:
 * see docs/adr/0008-application-shell-and-pwa.md.
 */
import { create } from 'zustand';

/** Chromium only, and not yet in TypeScript's DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

interface PwaState {
  /** `unknown` covers browsers that install only from their own menu. */
  readonly installation: 'unknown' | 'available' | 'installed';
  readonly isUpdateAvailable: boolean;
}

export const usePwaStore = create<PwaState>()(() => ({
  installation: 'unknown',
  isUpdateAvailable: false,
}));

let installPrompt: BeforeInstallPromptEvent | null = null;

/** Opens the browser's installation dialog. Needs a click, and works once per offer. */
export async function promptInstallation(): Promise<void> {
  const prompt = installPrompt;
  if (!prompt) return;
  installPrompt = null;
  usePwaStore.setState({ installation: 'unknown' });
  await prompt.prompt();
}

const ENTRY_FILES = 'script[type="module"][src], link[rel="stylesheet"][href]';

const entryFiles = (page: Document) =>
  [...page.querySelectorAll(ENTRY_FILES)].map(
    (element) => element.getAttribute('src') ?? element.getAttribute('href'),
  );

/** Built files have a hash in their name, so a new version refers to files unknown here. */
export async function checkForUpdate(): Promise<void> {
  try {
    const response = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' });
    if (!response.ok) return;
    const latest = new DOMParser().parseFromString(await response.text(), 'text/html');
    const loaded = new Set(entryFiles(document));
    if (entryFiles(latest).some((file) => !loaded.has(file))) {
      usePwaStore.setState({ isUpdateAvailable: true });
    }
  } catch {
    // The server is unreachable. The next check will tell.
  }
}

const UPDATE_INTERVAL_MS = 10 * 60_000;

interface Options {
  /** The development server replaces modules by itself and has no built files to compare. */
  checksForUpdates?: boolean;
}

export function startPwa({ checksForUpdates = import.meta.env.PROD }: Options = {}): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  window.addEventListener(
    'beforeinstallprompt',
    (event) => {
      // Offered from the interface instead of at a moment the browser chooses.
      event.preventDefault();
      installPrompt = event as BeforeInstallPromptEvent;
      usePwaStore.setState({ installation: 'available' });
    },
    { signal },
  );
  window.addEventListener(
    'appinstalled',
    () => {
      installPrompt = null;
      usePwaStore.setState({ installation: 'installed' });
    },
    { signal },
  );
  if (!checksForUpdates) return () => listeners.abort();

  // An installed window can stay open for days, without an address bar to reload it from.
  const timer = setInterval(() => void checkForUpdate(), UPDATE_INTERVAL_MS);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden) void checkForUpdate();
    },
    { signal },
  );
  // A part of this version that was never loaded may be gone from the server.
  window.addEventListener('vite:preloadError', () => void checkForUpdate(), { signal });
  return () => {
    clearInterval(timer);
    listeners.abort();
  };
}

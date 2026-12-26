import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { installFakeDisplay } from './fake-display.ts';

// Modules read these when they load.
installFakeDisplay();

afterEach(cleanup);

// jsdom implements neither. Null is what a browser without WebGL returns.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
vi.mock('howler', () => ({ Howler: { noAudio: true } }));

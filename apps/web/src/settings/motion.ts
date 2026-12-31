import { usePresentationSettings } from './presentation.ts';

const LESS_MOTION = '(prefers-reduced-motion: reduce)';

/** Whether animations are left out, by choice or because the operating system asks for it. */
export function isMotionReduced(): boolean {
  const { motion } = usePresentationSettings.getState();
  return motion === 'reduced' || (motion === 'system' && matchMedia(LESS_MOTION).matches);
}

/**
 * How long an animation takes with the current settings. For timers in code. Styles use the duration
 * tokens, which follow the same settings.
 */
export function presentationDuration(milliseconds: number): number {
  return isMotionReduced() ? 0 : milliseconds / usePresentationSettings.getState().animationSpeed;
}

/** Keeps the document's motion tokens in step with the settings: see styles/tokens.css. */
export function startMotionSettings(): () => void {
  const apply = () => {
    const root = document.documentElement;
    root.dataset['motion'] = isMotionReduced() ? 'reduced' : 'full';
    root.style.setProperty('--motion-scale', String(presentationDuration(1)));
  };
  apply();
  const query = matchMedia(LESS_MOTION);
  query.addEventListener('change', apply);
  const stopSettings = usePresentationSettings.subscribe(apply);
  return () => {
    query.removeEventListener('change', apply);
    stopSettings();
  };
}

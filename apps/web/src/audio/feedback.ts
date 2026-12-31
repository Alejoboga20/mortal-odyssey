/** What the interface tells someone, whatever it sounds like. Always visible or readable as well. */
export const FEEDBACK_CUES = [
  'navigate',
  'confirm',
  'cancel',
  'invalid',
  'open',
  'close',
  'notify',
] as const;
export type FeedbackCue = (typeof FEEDBACK_CUES)[number];

const listeners = new Set<(cue: FeedbackCue) => void>();

/**
 * Call it where something happens: in an event handler, never while React renders or in an effect that may
 * run twice.
 */
export function emitFeedback(cue: FeedbackCue): void {
  for (const listener of listeners) listener(cue);
}

export function onFeedback(listener: (cue: FeedbackCue) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

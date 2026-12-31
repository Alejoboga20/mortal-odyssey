import { Howler } from 'howler';

import { usePresentationSettings } from '../settings/presentation.ts';
import { onFeedback, type FeedbackCue } from './feedback.ts';

interface Tone {
  /** In hertz, one after the other. */
  readonly notes: readonly number[];
  readonly noteMs: number;
  readonly loudness: number;
}

/** Original, computed tones. PROVISIONAL placeholders until the game has a sound designer. */
const TONES: Readonly<Record<FeedbackCue, Tone>> = {
  navigate: { notes: [520], noteMs: 35, loudness: 0.12 },
  confirm: { notes: [520, 780], noteMs: 55, loudness: 0.2 },
  cancel: { notes: [520, 390], noteMs: 55, loudness: 0.18 },
  invalid: { notes: [196, 185], noteMs: 80, loudness: 0.25 },
  open: { notes: [390, 520, 655], noteMs: 45, loudness: 0.16 },
  close: { notes: [655, 520, 390], noteMs: 45, loudness: 0.16 },
  notify: { notes: [655, 985], noteMs: 90, loudness: 0.2 },
};

/** A second cue of the same kind within this time is the same event. */
const SAME_CUE_MS = 40;

function play(cue: FeedbackCue): void {
  const { masterVolume, effectsVolume } = usePresentationSettings.getState();
  if (Howler.noAudio || masterVolume * effectsVolume === 0) return;
  // Also creates the audio context, the first time.
  Howler.volume(masterVolume);
  const context = Howler.ctx as AudioContext | null;
  if (!context) return;
  if (context.state !== 'running') {
    // Browsers start audio only after a click or a key. Late sounds would confuse, so this one is lost.
    void context.resume().catch(() => undefined);
    return;
  }

  const { notes, noteMs, loudness } = TONES[cue];
  const seconds = noteMs / 1000;
  const gain = context.createGain();
  gain.connect(Howler.masterGain);
  const oscillator = context.createOscillator();
  oscillator.type = 'triangle';
  oscillator.connect(gain);
  const start = context.currentTime;
  notes.forEach((note, index) => {
    oscillator.frequency.setValueAtTime(note, start + index * seconds);
  });
  const end = start + notes.length * seconds;
  gain.gain.setValueAtTime(loudness * effectsVolume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
  oscillator.start(start);
  oscillator.stop(end + 0.05);
  oscillator.onended = () => {
    gain.disconnect();
  };
}

/** Plays a sound for each cue. The one place that connects feedback with audio. */
export function startInterfaceSounds(playCue: (cue: FeedbackCue) => void = play): () => void {
  const lastPlayed = new Map<FeedbackCue, number>();
  return onFeedback((cue) => {
    const now = performance.now();
    if (now - (lastPlayed.get(cue) ?? -Infinity) < SAME_CUE_MS) return;
    lastPlayed.set(cue, now);
    playCue(cue);
  });
}

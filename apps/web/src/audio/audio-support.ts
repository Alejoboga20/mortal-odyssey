import { Howler } from 'howler';

/** Whether Howler.js found a usable audio backend in this browser. */
export function isAudioSupported(): boolean {
  return !Howler.noAudio;
}

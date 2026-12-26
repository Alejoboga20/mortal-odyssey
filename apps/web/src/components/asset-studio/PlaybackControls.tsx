import { PLAYBACK_SPEEDS, useAssetStudioStore } from '../../stores/asset-studio-store.ts';
import { Choice } from '../Choice.tsx';
import { StatusRow } from '../StatusRow.tsx';
import { Button } from '../ui/button.tsx';
import { Toggle } from './Toggle.tsx';

/** Only for models that contain animations. */
export function PlaybackControls() {
  const model = useAssetStudioStore((state) => state.model);
  const playback = useAssetStudioStore((state) => state.playback);
  const { updatePlayback, play, pause, restart } = useAssetStudioStore.getState();
  if (model.status !== 'ready' || model.clips.length === 0) return null;

  const playable = model.clips.filter((clip) => clip.isPlayable);
  const clip = playable.find(({ name }) => name === playback.clipName);
  return (
    <section aria-label="Animation">
      <h3 className="font-medium">Animation</h3>
      {model.clips
        .filter(({ isPlayable }) => !isPlayable)
        .map(({ name }) => (
          <p key={name} role="alert" className="text-sm">
            &quot;{name}&quot; moves nothing in this model, so it cannot be played.
          </p>
        ))}
      {clip && (
        <>
          <Choice
            label="Clip"
            options={playable.map(({ name }) => name)}
            value={clip.name}
            onChange={(clipName) => {
              updatePlayback({ clipName });
              restart();
            }}
          />
          <StatusRow label="Duration" value={`${clip.durationSeconds.toFixed(2)} s`} />
          <StatusRow label="Playback" value={playback.status} />
          <Choice
            label="Speed"
            options={PLAYBACK_SPEEDS}
            format={(speed) => `${speed}×`}
            value={playback.speed}
            onChange={(speed) => {
              updatePlayback({ speed });
            }}
          />
          <Toggle
            label="Loop"
            isOn={playback.isLooping}
            onChange={(isLooping) => {
              updatePlayback({ isLooping });
            }}
          />
          <div className="flex gap-2 pt-3">
            {playback.status === 'playing' ? (
              <Button variant="outline" onClick={pause}>
                Pause
              </Button>
            ) : (
              <Button variant="outline" onClick={play}>
                Play
              </Button>
            )}
            <Button variant="outline" onClick={restart}>
              Restart
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

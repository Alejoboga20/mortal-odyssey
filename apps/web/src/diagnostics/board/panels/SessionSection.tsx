import { useState } from 'react';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { isSameGame, replay } from '../diagnostic-game.ts';
import { CHARACTERS } from '../gameplay-fixtures.ts';
import { CHARACTER_IDS } from '../party.ts';

const PROFESSION_IDS = [...CHARACTERS.professions.keys()];

/** Seed, party, saving and replaying. The text is all there is: nothing is stored anywhere. */
export function SessionSection() {
  const { setup, session } = useBoardSandboxStore((state) => state.game);
  const commands = useBoardSandboxStore((state) => state.log.length);
  const { startGame, save, load } = useBoardSandboxStore.getState();
  const [seed, setSeed] = useState(setup.seed);
  const [professions, setProfessions] = useState(setup.professions);
  const [text, setText] = useState('');
  const [result, setResult] = useState('not checked');

  const check = () => {
    const { game, log } = useBoardSandboxStore.getState();
    try {
      const isSame = isSameGame(replay(game.setup, log), game);
      setResult(`${isSame ? 'identical' : 'DIFFERENT'} after ${log.length} commands`);
    } catch (error) {
      setResult(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <section aria-label="Session">
      <h2 className="font-medium">Session</h2>
      <StatusRow label="Session seed" value={setup.seed} />
      <StatusRow label="Revision" value={String(session.revision)} />
      <StatusRow label="Commands" value={String(commands)} />
      <StatusRow label="Replay" value={result} />
      <div className="grid grid-cols-2 gap-2 pt-3">
        <Button variant="outline" className="col-span-2" onClick={check}>
          Replay the commands and compare
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setText(save());
          }}
        >
          Save as text
        </Button>
        <Button variant="outline" disabled={text === ''} onClick={() => load(text)}>
          Load the text
        </Button>
      </div>
      <textarea
        aria-label="Saved session"
        className="mt-2 h-16 w-full rounded-lg border bg-background p-2 text-xs"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <h3 className="pt-3 text-sm font-medium">Another game</h3>
      <label className="flex items-center justify-between gap-4 border-b py-2 text-sm">
        Seed of the next game
        <input
          className="h-8 w-32 rounded-lg border bg-background px-2"
          value={seed}
          onChange={(event) => {
            setSeed(event.target.value);
          }}
        />
      </label>
      {CHARACTER_IDS.map((id, index) => (
        <Choice
          key={id}
          label={`Profession of character ${index + 1}`}
          options={PROFESSION_IDS}
          value={professions[id]}
          format={(professionId) => CHARACTERS.professions.get(professionId)?.name ?? professionId}
          onChange={(professionId) => {
            setProfessions({ ...professions, [id]: professionId });
          }}
        />
      ))}
      <Button
        className="mt-3 w-full"
        onClick={() => {
          startGame({ seed, professions });
          setResult('not checked');
        }}
      >
        Start a new game
      </Button>
    </section>
  );
}

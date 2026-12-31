import { useEffect, useState } from 'react';

import {
  CollectiveApproval,
  ControllerHint,
  FocusableButton,
  FocusableCard,
  FocusableGrid,
  FocusRegion,
  FocusScope,
  Modal,
  OptionRow,
  Panel,
  PlayerIndicator,
  ReadyState,
  WrathWarning,
  type CollectiveApprovalProps,
} from '../../game-ui/index.ts';
import { useInputState } from '../../hooks/use-input.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS, type LocalPlayerSlot } from '../../input/index.ts';
import { APPROVALS_REQUIRED, PROFESSIONS } from './fixtures.ts';

const NAMES: Record<LocalPlayerSlot, string> = { 1: 'Ada', 2: 'Bruno', 3: 'Carla', 4: 'Dario' };
const STATUSES = ['open', 'approved', 'rejected', 'outdated'] as const;
type Kind = keyof typeof APPROVALS_REQUIRED;
const KINDS: readonly Kind[] = ['construction', 'demolition'];

export function PlayersSection() {
  const [presses, setPresses] = useState<readonly string[]>([]);
  const log = (text: string) => {
    setPresses((previous) => [text, ...previous].slice(0, 4));
  };

  // Devices may take a free seat here, as in a lobby.
  useEffect(() => {
    inputSystem.setJoiningEnabled(true);
    return () => {
      inputSystem.setJoiningEnabled(false);
    };
  }, []);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Seats />
      <Turn onPress={log} />
      <Professions onPress={log} />
      <Approval onPress={log} />
      <Panel title="Accepted presses">
        <ul aria-label="Accepted presses" className="min-h-24 type-hud">
          {presses.map((press, index) => (
            <li key={index}>{press}</li>
          ))}
        </ul>
      </Panel>
      <Panel title="Ready">
        <ReadyState
          players={[
            { player: 1, name: NAMES[1], isReady: true },
            { player: 2, name: NAMES[2], isReady: false },
            { player: 3, name: NAMES[3], isReady: false, note: 'Controller disconnected' },
          ]}
        />
      </Panel>
    </div>
  );
}

function Seats() {
  const assignments = useInputState((state) => state.assignments);
  const devices = useInputState((state) => state.devices);
  const keyboard = devices.find(({ kind }) => kind === 'keyboard-mouse');
  return (
    <Panel title="Seats">
      <p className="flex flex-wrap items-center gap-2 type-secondary text-content-muted">
        A controller takes a seat with its confirm button. The keyboard and mouse choose one here.
      </p>
      <FocusRegion className="flex flex-col gap-3">
        {LOCAL_PLAYER_SLOTS.map((slot) => {
          const isKeyboard = keyboard !== undefined && assignments[slot]?.deviceId === keyboard.id;
          return (
            <FocusableButton
              key={slot}
              id={`seat-${slot}`}
              isSelected={isKeyboard}
              onPress={() => {
                if (isKeyboard) inputSystem.unassignSlot(slot);
                else if (keyboard) inputSystem.assignDevice(slot, keyboard.id);
              }}
            >
              <PlayerIndicator player={slot} name={NAMES[slot]} />
              <span className="type-secondary">{assignments[slot]?.deviceName ?? 'Free'}</span>
            </FocusableButton>
          );
        })}
      </FocusRegion>
    </Panel>
  );
}

/** A scope that belongs to one player. The others go on using the screen around it. */
function Turn({ onPress }: { onPress: (text: string) => void }) {
  const [owner, setOwner] = useState<LocalPlayerSlot>(1);
  const [isActive, setIsActive] = useState(false);
  return (
    <Panel title="One player’s turn">
      <OptionRow
        id="turn-owner"
        label="Whose turn"
        options={LOCAL_PLAYER_SLOTS}
        value={owner}
        format={(slot) => `P${slot} ${NAMES[slot]}`}
        onChange={setOwner}
      />
      <FocusableButton
        id="turn"
        isSelected={isActive}
        onPress={() => {
          setIsActive(!isActive);
        }}
      >
        {isActive ? 'End the turn' : 'Begin the turn'}
      </FocusableButton>
      <FocusScope
        owner={[owner]}
        isActive={isActive}
        aria-label="Actions in turn"
        role="group"
        className={`flex flex-wrap items-center gap-4 rounded-control border p-4 ${isActive ? 'border-gold' : 'border-line opacity-60'}`}
        onCancel={() => {
          setIsActive(false);
        }}
      >
        <PlayerIndicator player={owner} name={NAMES[owner]} />
        {['Move', 'Attack', 'Defend'].map((action) => (
          <FocusableButton
            key={action}
            onPress={({ player }) => {
              onPress(`P${String(player)}: ${action}`);
            }}
          >
            {action}
          </FocusableButton>
        ))}
        <ControllerHint subject="cancel" label="Leave" owner={[owner]} />
      </FocusScope>
    </Panel>
  );
}

/** Everyone chooses at the same time, each with a focus of their own. */
function Professions({ onPress }: { onPress: (text: string) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [chosen, setChosen] = useState<Partial<Record<LocalPlayerSlot, string>>>({});
  return (
    <Panel title="Choosing at the same time">
      <p className="type-secondary text-content-muted">
        Every player with a seat has a focus of their own. Take a seat first.
      </p>
      <FocusableButton
        id="professions"
        onPress={() => {
          setIsOpen(true);
        }}
      >
        Choose professions
      </FocusableButton>
      {isOpen && (
        <Modal
          title="Choose a profession"
          cursors="each"
          onCancel={() => {
            setIsOpen(false);
          }}
        >
          <FocusableGrid label="Professions" columns={4} className="gap-5 p-3 pt-6">
            {PROFESSIONS.map((profession) => (
              <FocusableCard
                key={profession}
                id={profession}
                label={profession}
                className="min-h-28"
                onPress={({ player }) => {
                  if (player === null) return;
                  setChosen((previous) => ({ ...previous, [player]: profession }));
                  onPress(`P${player}: ${profession}`);
                }}
              >
                <span className="type-hud">{profession}</span>
                <span className="mt-auto flex flex-wrap gap-1">
                  {LOCAL_PLAYER_SLOTS.filter((slot) => chosen[slot] === profession).map((slot) => (
                    <PlayerIndicator key={slot} player={slot} name="✓" />
                  ))}
                </span>
              </FocusableCard>
            ))}
          </FocusableGrid>
          <ControllerHint subject="cancel" label="Close" />
        </Modal>
      )}
    </Panel>
  );
}

/** Records answers only. What they lead to is chosen by hand, because no rule belongs here. */
function Approval({ onPress }: { onPress: (text: string) => void }) {
  const [count, setCount] = useState<LocalPlayerSlot>(2);
  const [kind, setKind] = useState<Kind>('construction');
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('open');
  const [responses, setResponses] = useState<
    Partial<Record<LocalPlayerSlot, 'approved' | 'rejected'>>
  >({});
  const [isOpen, setIsOpen] = useState(false);
  const isDemolition = kind === 'demolition';
  const props: CollectiveApprovalProps = {
    title: isDemolition ? 'Demolish the temple of Hephaestus?' : 'Build a port?',
    proposer: { player: 1, name: NAMES[1] },
    participants: LOCAL_PLAYER_SLOTS.filter((slot) => slot <= count).map((player) => ({
      player,
      name: NAMES[player],
      response: responses[player] ?? 'pending',
      mayRespond: responses[player] === undefined,
    })),
    required: {
      approvals: APPROVALS_REQUIRED[kind][count],
      rule: isDemolition ? 'Every player must agree.' : 'More than half of the players must agree.',
    },
    status,
    cancellableBy: [1],
    onRespond: (player, response) => {
      setResponses((previous) => ({ ...previous, [player]: response }));
      onPress(`P${player}: ${response}`);
    },
    onCancel: (player) => {
      setIsOpen(false);
      onPress(`P${player}: withdrawn`);
    },
    children: isDemolition ? (
      <p>The settlement would be without a temple until another one is built.</p>
    ) : (
      <p>20 wood and 8 stone from the shared storage.</p>
    ),
    warning: isDemolition && (
      <WrathWarning
        deity="Hephaestus"
        consequence="Ends his blessing at once, and crafting becomes harder for a time."
      />
    ),
  };
  if (!isDemolition) delete props.warning;
  return (
    <Panel title="Decision of the group">
      <OptionRow
        id="vote-count"
        label="Human players"
        options={LOCAL_PLAYER_SLOTS}
        value={count}
        onChange={setCount}
      />
      <OptionRow id="vote-kind" label="Proposal" options={KINDS} value={kind} onChange={setKind} />
      <OptionRow
        id="vote-status"
        label="What the rules answer"
        options={STATUSES}
        value={status}
        onChange={setStatus}
      />
      <FocusableButton
        id="vote"
        onPress={() => {
          setResponses({});
          setIsOpen(true);
        }}
      >
        Propose it as P1
      </FocusableButton>
      {isOpen && <CollectiveApproval {...props} />}
    </Panel>
  );
}

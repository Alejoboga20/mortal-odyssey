import { useState } from 'react';

import {
  ConfirmationDialog,
  FocusableButton,
  FocusRegion,
  Modal,
  Panel,
  ScrollableList,
  ScrollableText,
} from '../../game-ui/index.ts';

type Window = 'plain' | 'nested' | 'destructive' | 'pending' | null;
const FIRST_ENTRIES = Array.from({ length: 9 }, (_, index) => index + 1);

export function ControlsSection({ onNews }: { onNews: (text: string) => void }) {
  const [window, setWindow] = useState<Window>(null);
  const [isChosen, setIsChosen] = useState(true);
  const [entries, setEntries] = useState<readonly number[]>(FIRST_ENTRIES);
  const [presses, setPresses] = useState(0);
  const close = () => {
    setWindow(null);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
      <Panel title="States of a button">
        <FocusRegion className="flex flex-col gap-4">
          <FocusableButton
            id="default"
            onPress={() => {
              setPresses(presses + 1);
            }}
          >
            Pressed {presses} times
          </FocusableButton>
          <FocusableButton
            isSelected={isChosen}
            onPress={() => {
              setIsChosen(!isChosen);
            }}
          >
            {isChosen ? 'Selected' : 'Not selected'}
          </FocusableButton>
          <FocusableButton
            unavailable="Needs a forge in the settlement"
            onPress={() => {
              onNews('This must never appear');
            }}
          >
            Unavailable
          </FocusableButton>
          <FocusableButton
            isDisabled
            onPress={() => {
              onNews('This must never appear');
            }}
          >
            Disabled, skipped
          </FocusableButton>
          <FocusableButton
            isPending
            onPress={() => {
              onNews('This must never appear');
            }}
          >
            Pending
          </FocusableButton>
          <FocusableButton
            variant="destructive"
            onPress={() => {
              setWindow('destructive');
            }}
          >
            Destructive
          </FocusableButton>
        </FocusRegion>
      </Panel>

      <Panel title="List that changes">
        <p className="type-secondary text-content-muted">
          Pressing an entry removes it. The focus goes to the next one.
        </p>
        <ScrollableList label="Entries" empty="Nothing is left." className="max-h-88">
          {entries.map((entry) => (
            <FocusableButton
              key={entry}
              id={`entry-${entry}`}
              className="w-full"
              onPress={() => {
                setEntries(entries.filter((each) => each !== entry));
              }}
            >
              Entry {entry}
            </FocusableButton>
          ))}
        </ScrollableList>
        <FocusableButton
          onPress={() => {
            setEntries(FIRST_ENTRIES);
          }}
        >
          Restore the entries
        </FocusableButton>
      </Panel>

      <div className="flex flex-col gap-6">
        <Panel title="Windows">
          <FocusableButton
            id="open-window"
            onPress={() => {
              setWindow('plain');
            }}
          >
            Open a window
          </FocusableButton>
          <FocusableButton
            onPress={() => {
              onNews('The harbor master wants a word');
            }}
          >
            Show a notification
          </FocusableButton>
        </Panel>
        <Panel title="Long text" surface="paper">
          <ScrollableText label="The story so far" className="max-h-52">
            <p>
              Four mortals set out from a village that no map bothers to name. They had one spear, a
              book of arguments, and a plan that nobody had written down.
            </p>
            <p className="mt-4">
              The first night they lost the plan. The second night they lost the road. On the third
              morning a goat led them to a harbor without ships, and refused to say more.
            </p>
            <p className="mt-4">
              It is generally agreed that the gods were watching. It is less generally agreed that
              they were paying attention.
            </p>
          </ScrollableText>
        </Panel>
      </div>

      {(window === 'plain' || window === 'nested') && (
        <Modal
          title="A window"
          initialFocus="close"
          onCancel={close}
          footer={
            <>
              <FocusableButton
                id="ask"
                onPress={() => {
                  setWindow('nested');
                }}
              >
                Ask something else
              </FocusableButton>
              <FocusableButton id="close" variant="primary" onPress={close}>
                Close
              </FocusableButton>
            </>
          }
        >
          <p>Nothing behind this window gets any input. Closing it returns to where you were.</p>
        </Modal>
      )}
      {window === 'nested' && (
        <ConfirmationDialog
          title="A question above the window"
          confirmLabel="Close both"
          onConfirm={close}
          onCancel={() => {
            setWindow('plain');
          }}
        >
          <p>Cancelling returns to the window below.</p>
        </ConfirmationDialog>
      )}
      {(window === 'destructive' || window === 'pending') && (
        <ConfirmationDialog
          title="Discard the amphora?"
          confirmLabel="Discard"
          isDestructive
          isPending={window === 'pending'}
          onConfirm={() => {
            setWindow('pending');
            setTimeout(() => {
              setWindow(null);
              onNews('Pretended to discard it');
            }, 1200);
          }}
          onCancel={close}
        >
          <p>It would be gone for good. This example changes nothing.</p>
        </ConfirmationDialog>
      )}
    </div>
  );
}

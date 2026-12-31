import type { ReactNode } from 'react';

import { PlayerIndicator } from '../character/PlayerIndicator.tsx';
import { FocusableButton } from '../controls/FocusableButton.tsx';
import { ControllerHint } from '../hints/ControllerHint.tsx';
import { Icon, type IconName } from '../icons/Icon.tsx';
import { Modal } from '../layout/Modal.tsx';
import { FocusRegion } from '../navigation/FocusRegion.tsx';
import { useCommand } from '../navigation/use-navigation.ts';
import type { LocalPlayerSlot } from '../../input/index.ts';

export type VoteResponse = 'pending' | 'approved' | 'rejected';

/** One human player, never a character. */
export interface VoteParticipant {
  readonly player: LocalPlayerSlot;
  readonly name: string;
  readonly response: VoteResponse;
  /** Whether the rules accept an answer from this player now. */
  readonly mayRespond: boolean;
  /**
   * Anything the rules say about this player, such as a missing controller. What that means for the vote is
   * undecided, so nothing is assumed here.
   */
  readonly note?: string | undefined;
}

export interface CollectiveApprovalProps {
  title: string;
  proposer: { readonly player: LocalPlayerSlot; readonly name: string };
  /** The proposal, its costs and its known risks. */
  children: ReactNode;
  /** What makes it irreversible. The focus starts on rejecting then. */
  warning?: ReactNode;
  participants: readonly VoteParticipant[];
  /** From the rules: how many approvals it takes, and why, such as "Every player must agree". */
  required: { readonly approvals: number; readonly rule: string };
  /** From the rules. This component never decides that a vote has ended. */
  status: 'open' | 'approved' | 'rejected' | 'cancelled' | 'outdated';
  /** Who may withdraw the proposal, or close the window once it has ended. */
  cancellableBy: readonly LocalPlayerSlot[];
  onRespond: (player: LocalPlayerSlot, response: 'approved' | 'rejected') => void;
  onCancel: (player: LocalPlayerSlot) => void;
}

const RESPONSES: Record<VoteResponse, { label: string; icon: IconName; color: string }> = {
  pending: { label: 'Deciding', icon: 'wait', color: 'text-content-muted' },
  approved: { label: 'Approves', icon: 'check', color: 'text-success-text' },
  rejected: { label: 'Rejects', icon: 'cross', color: 'text-danger-text' },
};

const STATUSES: Record<Exclude<CollectiveApprovalProps['status'], 'open'>, string> = {
  approved: 'The proposal is approved.',
  rejected: 'The proposal is rejected.',
  cancelled: 'The proposal was withdrawn.',
  outdated: 'The situation has changed, so this proposal no longer counts.',
};

/**
 * Shows a decision of the group and hands each player's answer to the rules. Everyone answers with their
 * own device and has a focus of their own.
 */
export function CollectiveApproval({
  title,
  proposer,
  children,
  warning,
  participants,
  required,
  status,
  cancellableBy,
  onRespond,
  onCancel,
}: CollectiveApprovalProps) {
  const isOpen = status === 'open';
  const voters = isOpen
    ? participants.filter(({ mayRespond }) => mayRespond).map(({ player }) => player)
    : [];
  const approvals = participants.filter(({ response }) => response === 'approved').length;
  return (
    <Modal
      title={title}
      role={warning === undefined ? 'dialog' : 'alertdialog'}
      owner={voters}
      cursors="each"
      initialFocus={warning === undefined ? 'approve' : 'reject'}
      footer={
        isOpen && (
          <FocusRegion className="flex flex-wrap gap-5">
            <FocusableButton
              id="reject"
              icon="cross"
              onPress={({ player }) => {
                if (player !== null) onRespond(player, 'rejected');
              }}
            >
              Reject
            </FocusableButton>
            <FocusableButton
              id="approve"
              icon="check"
              variant={warning === undefined ? 'primary' : 'destructive'}
              onPress={({ player }) => {
                if (player !== null) onRespond(player, 'approved');
              }}
            >
              Approve
            </FocusableButton>
          </FocusRegion>
        )
      }
    >
      <Withdrawal cancellableBy={cancellableBy} onCancel={onCancel} />
      <p className="flex items-center gap-3 type-secondary text-content-muted">
        Proposed by <PlayerIndicator player={proposer.player} name={proposer.name} />
      </p>
      {children}
      {warning}
      <ul aria-label="Votes" className="grid gap-3 sm:grid-cols-2">
        {participants.map(({ player, name, response, note }) => {
          const { label, icon, color } = RESPONSES[response];
          return (
            <li
              key={player}
              className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-surface-line p-3"
            >
              <PlayerIndicator player={player} name={name} />
              <span className={`flex items-center gap-2 type-hud ${color}`}>
                <Icon name={icon} />
                {label}
              </span>
              {note !== undefined && (
                <span className="w-full type-secondary text-danger-text">{note}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p role="status" aria-label="Vote" className="type-hud">
        <span className="numeric">
          {approvals} of {required.approvals} approvals.
        </span>{' '}
        {isOpen ? required.rule : STATUSES[status]}
      </p>
      {cancellableBy.length > 0 && (
        <ControllerHint
          subject="cancel"
          label={isOpen ? 'Withdraw the proposal' : 'Close'}
          owner={cancellableBy}
        />
      )}
    </Modal>
  );
}

/** Inside the window's scope. Open to those who may withdraw, also when they have voted already. */
function Withdrawal({
  cancellableBy,
  onCancel,
}: Pick<CollectiveApprovalProps, 'cancellableBy' | 'onCancel'>) {
  useCommand(
    'cancel',
    ({ player }) => {
      if (player !== null) onCancel(player);
    },
    cancellableBy,
  );
  return null;
}

import type { ReactNode } from 'react';

import { FocusableButton } from '../controls/FocusableButton.tsx';
import { ControllerHint } from '../hints/ControllerHint.tsx';
import { Modal } from '../layout/Modal.tsx';
import { FocusRegion } from '../navigation/FocusRegion.tsx';
import type { Press, ScopeOwner } from '../navigation/navigation-system.ts';

export interface ConfirmationDialogProps {
  title: string;
  /** What will happen. */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string | undefined;
  /** For what cannot be undone. The focus starts on cancelling then. */
  isDestructive?: boolean | undefined;
  /** The answer is being carried out. Neither button does anything until it is. */
  isPending?: boolean | undefined;
  owner?: ScopeOwner | undefined;
  onConfirm: (press: Press) => void;
  onCancel: (press: Press) => void;
}

/** Asks one person. For a decision of the group, use `CollectiveApproval`. */
export function ConfirmationDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  isDestructive = false,
  isPending = false,
  owner,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  return (
    <Modal
      title={title}
      role="alertdialog"
      owner={owner}
      initialFocus={isDestructive ? 'cancel' : 'confirm'}
      onCancel={isPending ? undefined : onCancel}
      footer={
        <FocusRegion className="flex flex-wrap items-center gap-5">
          <span className="mr-auto">
            <ControllerHint subject="cancel" label={cancelLabel} owner={owner} />
          </span>
          <FocusableButton id="cancel" isDisabled={isPending} onPress={onCancel}>
            {cancelLabel}
          </FocusableButton>
          <FocusableButton
            id="confirm"
            variant={isDestructive ? 'destructive' : 'primary'}
            isPending={isPending}
            onPress={onConfirm}
          >
            {confirmLabel}
          </FocusableButton>
        </FocusRegion>
      }
    >
      {children}
    </Modal>
  );
}

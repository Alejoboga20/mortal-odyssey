import type { ReactNode } from 'react';

import { FocusScope, type FocusScopeProps } from '../navigation/FocusScope.tsx';
import { Panel } from './Panel.tsx';

/**
 * A panel at the side of a screen that stays usable, such as details or a journal. It has a focus of its
 * own while active. For a question that must be answered first, use `Modal`.
 */
export function Overlay({
  title,
  side = 'right',
  children,
  ...scope
}: Pick<FocusScopeProps, 'id' | 'owner' | 'isActive' | 'initialFocus' | 'onCancel'> & {
  title: string;
  side?: 'left' | 'right' | undefined;
  children: ReactNode;
}) {
  return (
    <FocusScope
      {...scope}
      className={`absolute inset-y-6 z-(--layer-overlay) w-[28rem] max-w-[calc(100%-3rem)] appear ${side === 'left' ? 'left-6' : 'right-6'}`}
    >
      <Panel title={title} surface="elevated" className="h-full overflow-auto">
        {children}
      </Panel>
    </FocusScope>
  );
}

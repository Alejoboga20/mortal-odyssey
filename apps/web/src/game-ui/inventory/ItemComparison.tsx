import { Icon, type IconName } from '../icons/Icon.tsx';

/** One value of both items. Whether a change is good is the game's answer: less can be better. */
export interface ComparedValue {
  readonly label: string;
  readonly current: string;
  readonly candidate: string;
  readonly change: 'better' | 'worse' | 'same';
}

const CHANGES: Record<ComparedValue['change'], { icon: IconName; color: string }> = {
  better: { icon: 'up', color: 'text-success-text' },
  worse: { icon: 'down', color: 'text-danger-text' },
  same: { icon: 'equal', color: 'text-content-muted' },
};

export function ItemComparison({
  currentName,
  candidateName,
  values,
}: {
  currentName: string;
  candidateName: string;
  values: readonly ComparedValue[];
}) {
  return (
    <table className="w-full type-hud">
      <caption className="sr-only">
        {candidateName} compared with {currentName}
      </caption>
      <thead className="text-left text-content-muted">
        <tr className="border-b border-surface-line">
          <td />
          <th scope="col" className="p-2">
            {currentName} <span className="type-secondary">(equipped)</span>
          </th>
          <th scope="col" className="p-2">
            {candidateName}
          </th>
        </tr>
      </thead>
      <tbody>
        {values.map(({ label, current, candidate, change }) => (
          <tr key={label} className="border-b border-surface-line">
            <th scope="row" className="py-2 text-left font-normal text-content-muted">
              {label}
            </th>
            <td className="p-2 numeric">{current}</td>
            <td className={`p-2 numeric ${CHANGES[change].color}`}>
              <span className="inline-flex items-center gap-2">
                {candidate}
                <Icon name={CHANGES[change].icon} label={change} />
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

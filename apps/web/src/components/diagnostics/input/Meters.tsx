import type { ReactNode, Ref } from 'react';

/* These start neutral. The functions in meter-updates.ts then change them once per frame. */
export function StickMeter({ label, ref }: { label: string; ref: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} role="img" aria-label={label} className="flex flex-col items-center gap-1">
      <div className="relative size-16 rounded-full border">
        <div
          data-dot
          className="absolute top-1/2 left-1/2 size-3 -translate-1/2 rounded-full bg-foreground"
        />
      </div>
      <span className="text-xs">{label}</span>
      <span data-value className="text-xs tabular-nums">
        0.00, 0.00
      </span>
    </div>
  );
}

export function TriggerMeter({ label, ref }: { label: string; ref: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} role="img" aria-label={label} className="flex items-center gap-2 text-xs">
      <span className="w-6">{label}</span>
      <div className="h-2 flex-1 border">
        <div data-bar className="h-full w-0 bg-foreground" />
      </div>
      <span data-value className="tabular-nums">
        0.00
      </span>
    </div>
  );
}

export function Lamp({ name, children }: { name: string; children: ReactNode }) {
  return (
    <span
      data-lamp={name}
      data-active="false"
      className="rounded border px-1.5 py-0.5 text-center text-xs data-[active=true]:bg-foreground data-[active=true]:text-background"
    >
      {children}
    </span>
  );
}

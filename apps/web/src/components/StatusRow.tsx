export function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm">
      <span>{label}</span>
      <span role="status" aria-label={label}>
        {value}
      </span>
    </div>
  );
}

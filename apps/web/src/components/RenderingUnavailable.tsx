/** Takes the place of the canvas. The interface over it keeps working. */
export function RenderingUnavailable({ reason }: { reason: string }) {
  return (
    <div className="flex h-full items-center justify-end p-6">
      <p role="alert" className="max-w-sm text-sm">
        3D rendering is unavailable: {reason}
      </p>
    </div>
  );
}

import type { InputState } from '../../input/index.ts';

interface Props {
  availability: InputState['gamepadAvailability'];
  controllerCount: number;
}

/** Says what to do when controllers are, or may be, unavailable. */
export function GamepadAccessNotice({ availability, controllerCount }: Props) {
  return (
    <div className="flex flex-col gap-2 text-sm empty:hidden">
      {!window.isSecureContext && (
        <p role="alert" className="rounded-lg border border-destructive p-3">
          {window.location.origin} is not a secure context, so browsers may withhold controllers
          here. Open the page through HTTPS (for example Tailscale Serve) or through an SSH tunnel
          to localhost. See “Secure contexts” in docs/INPUT_SYSTEM.md.
        </p>
      )}
      {availability === 'unsupported' && (
        <p role="alert" className="rounded-lg border border-destructive p-3">
          This browser does not offer the Gamepad API
          {window.isSecureContext
            ? '. Use a current version of Chrome, Edge, Firefox or Safari.'
            : ' on this page. Try a secure context first, then another browser.'}{' '}
          Keyboard and mouse still work.
        </p>
      )}
      {availability === 'blocked' && (
        <p role="alert" className="rounded-lg border border-destructive p-3">
          A Permissions Policy blocks the Gamepad API. Open the page directly instead of inside a
          frame, and check the Permissions-Policy header of any proxy.
        </p>
      )}
      {availability === 'available' && controllerCount === 0 && (
        <p className="rounded-lg border p-3">
          No controller found. Browsers reveal a controller only after one of its buttons is pressed
          while this page has focus: click the page, then press a button. If nothing happens, check
          that the operating system sees the controller.
        </p>
      )}
    </div>
  );
}

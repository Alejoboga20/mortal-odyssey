export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The window the page runs in. Unknown when it was opened in full screen by the browser. */
export type WindowKind = 'browser' | 'standalone' | 'unknown';

/** Who made the window full screen. Only `application` can be undone by the page. */
export type FullscreenState = 'off' | 'application' | 'browser';

export type FullscreenIssue =
  /** The browser, or the frame that contains the page, does not allow it. */
  | 'unsupported'
  /** Browsers only allow it right after a click or a key. Controllers do not count. */
  | 'needs-activation'
  | 'rejected'
  /** Entered with the browser's own command, which only that command undoes. */
  | 'browser-controlled';

/** What the browser reports right now. Never persisted: see preferences.ts for choices. */
export interface DisplayState {
  readonly windowKind: WindowKind;
  readonly fullscreen: FullscreenState;
  readonly isFullscreenAvailable: boolean;
  /** Why the last request did nothing, until dismissed or resolved. */
  readonly fullscreenIssue: FullscreenIssue | null;
  /** In CSS pixels. */
  readonly viewport: Size;
  readonly devicePixelRatio: number;
  /** In physical pixels. Null while nothing is rendered. */
  readonly renderResolution: Size | null;
}

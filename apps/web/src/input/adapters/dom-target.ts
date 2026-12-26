const EDITABLE = 'input, select, textarea, [contenteditable]:not([contenteditable="false"])';
const INTERACTIVE = `button, a[href], summary, label, ${EDITABLE}`;

const matches = (event: Event, selector: string) =>
  event.target instanceof Element && event.target.closest(selector) !== null;

/** Typing in a field must not trigger actions. */
export const isInEditableElement = (event: Event) => matches(event, EDITABLE);

/** Clicks and Enter on page controls belong to those controls. */
export const isOnInteractiveElement = (event: Event) => matches(event, INTERACTIVE);

import { createContext, useContext } from 'react';

export const OverlayHostContext = createContext<HTMLElement | null>(null);

/** Where windows are put: above the screen, and below the application's own notices. */
export const useOverlayHost = () => useContext(OverlayHostContext);

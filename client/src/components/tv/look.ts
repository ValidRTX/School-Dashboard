import { createContext, useContext } from 'react';

/** true, wenn der Fernseher im Look „Glut-Gerät“ (wie die Kommandozentrale) läuft. */
export const GeraetCtx = createContext(false);
export const useGeraet = () => useContext(GeraetCtx);

/** Funken für den Hintergrund: feste Werte, damit sie bei jedem Laden gleich verteilt sind. */
export const FUNKEN = Array.from({ length: 18 }, (_, i) => ({
  '--x': `${(i * 37 + 11) % 100}vw`, '--d': `${16 + ((i * 7) % 15)}s`, '--s': `${-((i * 5) % 31)}s`,
  '--w': `${((i * 29) % 90) - 45}px`, '--g': `${2 + (i % 3)}px`,
}) as React.CSSProperties);

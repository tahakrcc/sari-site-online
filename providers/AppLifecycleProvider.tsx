import { sfx } from '@/lib/sound';
import { useSettings } from '@/store/settings';
import { Activity, ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

type ResumeState = { sequence: number; resumedAt: number; resuming: boolean; finishResume: (sequence: number) => void };
const ResumeContext = createContext<ResumeState>({ sequence: 0, resumedAt: 0, resuming: false, finishResume: () => {} });
export const useAppResume = () => useContext(ResumeContext);

// Activity preserves navigation state but disconnects effects/subscriptions while hidden.
// Background duration must not invalidate the session stored by ConvexAuthProvider.
export function AppLifecycleProvider({ children }: { children: ReactNode }) {
  const [foreground, setForeground] = useState(AppState.currentState === 'active' || AppState.currentState == null);
  const [resume, setResume] = useState({ sequence: 0, resumedAt: 0, resuming: false });
  const backgroundAt = useRef<number | null>(null);
  useEffect(() => {
    const syncSound = () => sfx.setActive(
      (Platform.OS === 'web' || AppState.currentState === 'active' || AppState.currentState == null)
      && useSettings.getState().sound,
    );
    syncSound();
    const unsubscribe = useSettings.subscribe(syncSound);
    const sub = AppState.addEventListener('change', (state) => {
      sfx.setActive(state === 'active' && useSettings.getState().sound);
      if (Platform.OS === 'web') return;
      if (state === 'background' || state === 'inactive') {
        // The iOS notification shade can be inactive without actually leaving the game.
        if (state === 'background' && backgroundAt.current === null) backgroundAt.current = performance.now();
        setForeground(false);
      } else if (state === 'active') {
        const elapsed = backgroundAt.current === null ? 0 : performance.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (elapsed >= 5_000) setResume((previous) => ({
          sequence: previous.sequence + 1, resumedAt: performance.now(), resuming: true,
        }));
        setForeground(true);
      }
    });
    return () => { sub.remove(); unsubscribe(); void sfx.release(); };
  }, []);
  const finishResume = (sequence: number) => setResume((previous) =>
    previous.sequence === sequence ? { ...previous, resuming: false } : previous);
  return <ResumeContext.Provider value={{ ...resume, finishResume }}>
    <Activity mode={foreground ? 'visible' : 'hidden'}>{children}</Activity>
  </ResumeContext.Provider>;
}

import { create } from 'zustand';

// Ekspertiz süresi. Kullanıcı ekranı terk etse bile süre arka planda akmaya devam eder;
// bittiğinde InspectionWatcher raporu üretir ve bildirim gösterir.
export const INSPECTION_DURATION_MS = 20_000;

type ActiveInspection = { startAt: number; durationMs: number };

type State = {
  active: Record<string, ActiveInspection>; // listingGameId → zamanlayıcı
  start: (listingGameId: string) => void;
  clear: (listingGameId: string) => void;
};

export const useInspectionTimers = create<State>((set) => ({
  active: {},
  start: (id) =>
    set((s) => (s.active[id] ? s : { active: { ...s.active, [id]: { startAt: Date.now(), durationMs: INSPECTION_DURATION_MS } } })),
  clear: (id) =>
    set((s) => {
      if (!s.active[id]) return s;
      const next = { ...s.active };
      delete next[id];
      return { active: next };
    }),
}));

export function inspectionRemainingMs(active: ActiveInspection | undefined, now: number): number {
  if (!active) return 0;
  return Math.max(0, active.durationMs - (now - active.startAt));
}

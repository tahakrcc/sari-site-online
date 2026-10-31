import { create } from 'zustand';

export { INSPECTION_DURATION_MS } from '@/shared/inspection';
import { INSPECTION_DURATION_MS } from '@/shared/inspection';

// Ekspertiz süresi. Kullanıcı ekranı terk etse bile süre arka planda akmaya devam eder;
// bittiğinde InspectionWatcher raporu üretir ve doğrudan rapor ekranını açar.
export type ActiveInspection = { startAt: number; durationMs: number; requestId?: string };

type State = {
  active: Record<string, ActiveInspection>; // listingGameId → zamanlayıcı
  start: (listingGameId: string, requestId?: string, startAt?: number) => void;
  clear: (listingGameId: string) => void;
};

export const useInspectionTimers = create<State>((set) => ({
  active: {},
  start: (id, requestId, startAt = Date.now()) =>
    set((s) => (s.active[id] ? s : { active: { ...s.active, [id]: { startAt, durationMs: INSPECTION_DURATION_MS, requestId } } })),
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

// A finished request from an old account/timer must not clear a replacement timer.
export function isCurrentInspection(id: string, timer: ActiveInspection): boolean {
  return useInspectionTimers.getState().active[id] === timer;
}

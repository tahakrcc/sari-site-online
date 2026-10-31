export type ShowroomPhase = 'preloading' | 'waiting' | 'revealed' | 'fallback' | 'closing' | 'done';
export type ShowroomEvent =
  | { type: 'start'; ready: boolean; unavailable?: boolean }
  | { type: 'ready' }
  | { type: 'timeout' }
  | { type: 'unavailable' }
  | { type: 'finish' }
  | { type: 'closed' };

// Preload on the approval screen; wait briefly after a confirmed purchase.
// Once the fallback is shown, late model readiness cannot replace it.
export function showroomSequence(phase: ShowroomPhase, event: ShowroomEvent): ShowroomPhase {
  if (event.type === 'closed' && phase === 'closing') return 'done';
  if (event.type === 'finish' && (phase === 'waiting' || phase === 'revealed' || phase === 'fallback')) return 'closing';
  if (event.type === 'finish' && phase === 'preloading') return 'done';
  if (event.type === 'start' && phase === 'preloading') return event.unavailable ? 'fallback' : event.ready ? 'revealed' : 'waiting';
  if (phase === 'waiting' && event.type === 'ready') return 'revealed';
  if ((phase === 'waiting' && event.type === 'timeout') ||
      ((phase === 'waiting' || phase === 'revealed') && event.type === 'unavailable')) return 'fallback';
  return phase;
}

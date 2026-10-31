import { useEffect, useState } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

// Completion/cancellation arrive through the live query. Only the expiry
// boundary needs a local wake-up; no repeated server refresh is necessary.
export function useRewardIntentStatus(nonce?: string, purpose: 'promotion' | 'quiz' | 'chest' | 'wheel' = 'promotion') {
  const status = useQuery(purpose === 'wheel' ? api.dailyWheel.adIntentStatus : purpose === 'chest' ? api.tkChests.adIntentStatus
    : purpose === 'quiz' ? api.carQuizAds.intentStatus : api.ads.intentStatus, nonce ? { nonce } : 'skip');
  const [expiredAt, setExpiredAt] = useState<number>();
  const deadline = nonce && status?.state === 'pending' ? status.expiresAt : undefined;
  useEffect(() => {
    if (deadline === undefined) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0) { setExpiredAt(deadline); return; }
    const timer = setTimeout(() => setExpiredAt(deadline), remaining);
    return () => clearTimeout(timer);
  }, [deadline, nonce]);
  return status?.state === 'pending' && (expiredAt === deadline || Date.now() >= status.expiresAt)
    ? { ...status, state: 'expired' as const }
    : status;
}

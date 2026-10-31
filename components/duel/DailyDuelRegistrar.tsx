import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useMutation } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { DAILY_DUEL_MIN_LEVEL, dailyDuelWindow } from '@/shared/dailyDuels';
import { logBackgroundError } from '@/lib/errors';

export function DailyDuelRegistrar({ level }: { level: number }) {
  const ensure = useMutation(api.dailyDuels.ensureDailyEntry);
  const lastDay = useRef<string | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    if (level < DAILY_DUEL_MIN_LEVEL) return;
    const register = () => {
      if (AppState.currentState !== 'active' || pending.current) return;
      const day = dailyDuelWindow(Date.now()).dayKey;
      if (lastDay.current === day) return;
      pending.current = true;
      void ensure({})
        .then(result => { if (result.status) lastDay.current = day; })
        .catch((error) => logBackgroundError('daily-duel-register', error))
        .finally(() => { pending.current = false; });
    };
    register();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') register(); });
    const interval = setInterval(register, 15 * 60 * 1_000);
    return () => { subscription.remove(); clearInterval(interval); };
  }, [ensure, level]);
  return null;
}

import { useEffect, useRef, useState } from 'react';

import { useInspectionTimers } from '@/store/inspection';
import { useInspectionMutations } from '@/hooks/api';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { logBackgroundError } from '@/lib/errors';

// Ekspertiz süresi biten aracın raporunu, kullanıcı hangi ekranda olursa olsun (hatta
// ekspertiz ekranından çıkmış olsa bile) arka planda üretir ve bittiğinde bildirir.
// Kök düzeyde (giriş yapılmış alanda) bir kez mount edilir.
export function InspectionWatcher() {
  const active = useInspectionTimers((s) => s.active);
  const clear = useInspectionTimers((s) => s.clear);
  const { runInspection } = useInspectionMutations();
  const firing = useRef<Set<string>>(new Set());
  const [, tick] = useState(0);

  // Saniyede bir tetikle (süre dolumunu yakalamak için).
  useEffect(() => {
    const t = setInterval(() => tick((n) => (n + 1) % 1_000_000), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const now = Date.now();
    for (const [id, timer] of Object.entries(active)) {
      if (now - timer.startAt >= timer.durationMs && !firing.current.has(id)) {
        firing.current.add(id);
        runInspection({ listingGameId: id })
          .then(() => Alert.alert('Ekspertiz tamamlandı', 'Ekspertiz raporu hazır. İlan detayından inceleyebilirsin.'))
          .catch((error) => logBackgroundError('inspection-complete', error))
          .finally(() => {
            clear(id);
            firing.current.delete(id);
          });
      }
    }
  });

  return null;
}

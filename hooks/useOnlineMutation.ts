import { useCallback } from 'react';
import { useMutation } from 'convex/react';
import type { FunctionReference } from 'convex/server';

import { useNetworkStatusOptional } from '@/providers/NetworkStatusProvider';
import { guardOfflineCall } from '@/hooks/offlineGate';

export { OFFLINE_ERROR_MESSAGE, OfflineError, isOfflineError, guardOfflineCall } from '@/hooks/offlineGate';

// `useMutation`'ın offline-korumalı sarmalayıcısı. Bağlantı 'offline' iken sunucuya
// İSTEK GÖNDERMEZ; anında OfflineError ile reddeder. Böylece para/araç taşıyan işlem
// belirsiz sürede asılı kalmaz — çağıran ekranın try/catch'i mesajı gösterir, finally
// bloğu buton kilidini (busy) çözer. Backend zaten idempotent olduğundan bu katman
// yalnızca UX/erken-çıkış içindir; 'unknown' (ilk ölçüm gelmeden) durumunda engellemez.
export function useOnlineMutation<Ref extends FunctionReference<'mutation'>>(ref: Ref) {
  const run = useMutation(ref);
  const { status } = useNetworkStatusOptional();
  return useCallback(
    (args: Ref['_args']): Promise<Ref['_returnType']> => guardOfflineCall(status, () => run(args)),
    [run, status],
  );
}

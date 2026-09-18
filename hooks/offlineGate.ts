import type { NetworkStatus } from '@/providers/NetworkStatusProvider';

export const OFFLINE_ERROR_MESSAGE =
  'Çevrimdışısın. Bu işlem için internet bağlantısı gerekiyor. Bağlanınca tekrar dene.';

// Bağlantı yokken tetiklenen para/araç taşıyan işlemlerde kullanılır. Sunucuya istek
// gönderilmediği için çağıranın mevcut try/catch'i bunu yakalayıp anlamlı mesaj gösterir.
export class OfflineError extends Error {
  constructor(message = OFFLINE_ERROR_MESSAGE) {
    super(message);
    this.name = 'OfflineError';
  }
}

export function isOfflineError(error: unknown): error is OfflineError {
  return error instanceof OfflineError;
}

// Saf kapı mantığı (React/convex bağımlılığı yok → izole test edilebilir). Yalnızca
// 'offline' iken reddeder; 'unknown' (ilk ölçüm gelmeden) ve 'online' iken isteği
// geçirir — yanlış pozitif engelleme yok.
export function guardOfflineCall<R>(status: NetworkStatus, invoke: () => Promise<R>): Promise<R> {
  if (status === 'offline') return Promise.reject(new OfflineError());
  return invoke();
}

/** Retry only transport/platform failures; business rule errors need user action. */
export function isTransientPurchaseFailure(reason: unknown): boolean {
  const message = reason instanceof Error ? reason.message : String(reason);
  if (/Uncaught (?:Error|ConvexError):|bağlantı yok/i.test(message)) return false;
  return /Server Error|Network request failed|connection (lost|closed)|write conflict|transaction conflict|temporarily unavailable/i.test(message);
}

export async function retryPurchaseOnce<T>(purchase: () => Promise<T>, wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 400))): Promise<T> {
  try {
    return await purchase();
  } catch (reason) {
    if (!isTransientPurchaseFailure(reason)) throw reason;
    await wait();
    return purchase();
  }
}

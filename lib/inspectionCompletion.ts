import { ConvexError } from 'convex/values';

/** Terminal business failures must never leave the inspection timer retrying. */
export function handleInspectionFailure(
  error: unknown,
  handlers: { cancel: (message: string) => void; retry: () => void },
) {
  const data = error instanceof ConvexError ? error.data : null;
  if (data && typeof data === 'object' && !Array.isArray(data)
    && data.code === 'INSPECTION_CANCELLED' && typeof data.message === 'string') {
    handlers.cancel(data.message);
  } else {
    handlers.retry();
  }
}

/** External cancellation/account reset may remove a timer without completing its retry. */
export function pruneInspectionRetries(retryAfter: Map<string, number>, active: Record<string, unknown>) {
  for (const id of retryAfter.keys()) if (!Object.prototype.hasOwnProperty.call(active, id)) retryAfter.delete(id);
}

import { operationalFingerprint, redactOperationalText } from '@/shared/operationalEvents';

export type ErrorEnvelope = {
  context: string;
  message: string;
  stack?: string;
  errorName?: string;
  source?: 'render' | 'unhandled' | 'rejection' | 'background';
  severity?: 'error' | 'fatal';
};

type ReporterGlobal = typeof globalThis & {
  __APP_ERROR_REPORTER__?: (event: ErrorEnvelope) => void | Promise<void>;
};

export function normalizeReportedError(error: unknown): Error {
  try { return error instanceof Error ? error : new Error(String(error)); }
  catch { return new Error('Unserializable thrown value'); }
}

// A broken reporter must never break a render boundary or create another rejection.
export function reportAppError(context: string, error: unknown, source: ErrorEnvelope['source'] = 'background') {
  try {
    const normalized = normalizeReportedError(error);
    const result = (globalThis as ReporterGlobal).__APP_ERROR_REPORTER__?.({
      context, message: normalized.message, stack: normalized.stack,
      errorName: normalized.name, source,
    });
    void Promise.resolve(result).catch(() => undefined);
  } catch {
    // Reporting is best effort, including normalization of unusual thrown values.
  }
}

export function createOperationalReporter(
  deliver: (event: ErrorEnvelope & { source: NonNullable<ErrorEnvelope['source']>; severity: 'error' | 'fatal' }) => Promise<unknown>,
  canSend: () => boolean,
  now: () => number = Date.now,
) {
  const windowMs = 5 * 60_000;
  let sent: { fingerprint: string; at: number }[] = [];
  let pending = false;
  return (event: ErrorEnvelope): void => {
    try {
      if (!canSend() || pending || event.errorName === 'ConvexError' || /^ConvexError\b/i.test(event.message.trim())) return;
      const safe = {
        context: redactOperationalText(event.context, 'context', 120),
        message: redactOperationalText(event.message, 'message', 500),
        errorName: event.errorName ? redactOperationalText(event.errorName, 'errorName', 80) : undefined,
        stack: event.stack ? redactOperationalText(event.stack, 'stack', 2_000) : undefined,
        source: event.source ?? 'background',
        severity: event.severity ?? (event.source === 'render' ? 'fatal' : 'error'),
      } as const;
      const current = now();
      sent = sent.filter(item => current - item.at < windowMs);
      const fingerprint = operationalFingerprint(safe.context, safe.message, safe.stack);
      if (sent.length >= 5 || sent.some(item => item.fingerprint === fingerprint)) return;
      // Count attempts, including failed delivery, so a failing service stays bounded.
      sent.push({ fingerprint, at: current });
      pending = true;
      try {
        void Promise.resolve(deliver(safe)).catch(() => undefined).finally(() => { pending = false; });
      } catch {
        pending = false;
      }
    } catch {
      // No recursive reporting, persistent queue or cross-account replay.
    }
  };
}

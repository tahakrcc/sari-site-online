import { LocalizedAlert } from '@/lib/localizedAlert';
import { serverErrorNotice } from '@/lib/convexLogger';

export function errorMessage(error: unknown, fallback = 'İşlem tamamlanamadı.') {
  if (!(error instanceof Error) || !error.message.trim()) return fallback;
  if (error.message.includes('[CONVEX')) return serverErrorNotice(error.message).message;
  return error.message;
}

export function notifyActionError(title: string, error: unknown, fallback?: string) {
  LocalizedAlert.alert(title, errorMessage(error, fallback));
}

export function logBackgroundError(context: string, error: unknown) {
  const normalized = error instanceof Error ? error : new Error(String(error));
  const event = {
    context,
    message: normalized.message,
    stack: normalized.stack,
    errorName: normalized.name,
    source: 'background' as const,
  };
  const reporter = (globalThis as typeof globalThis & {
    __APP_ERROR_REPORTER__?: (payload: typeof event) => void;
  }).__APP_ERROR_REPORTER__;
  try {
    reporter?.(event);
  } catch (reportingError) {
    console.warn('[observability-reporter]', reportingError);
  }
  console.warn(`[${context}] background operation failed`);
}

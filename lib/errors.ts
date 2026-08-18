import { LocalizedAlert } from '@/lib/localizedAlert';

export function errorMessage(error: unknown, fallback = 'İşlem tamamlanamadı.') {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export function notifyActionError(title: string, error: unknown, fallback?: string) {
  LocalizedAlert.alert(title, errorMessage(error, fallback));
}

export function logBackgroundError(context: string, error: unknown) {
  console.warn(`[${context}]`, error);
}

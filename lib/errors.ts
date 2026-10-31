import { LocalizedAlert } from '@/lib/localizedAlert';
import { userFacingErrorMessage } from '@/lib/errorPresentation';
import { reportAppError } from '@/lib/operationalReporter';

export function errorMessage(error: unknown, fallback = 'İşlem tamamlanamadı.') {
  return userFacingErrorMessage(error, fallback);
}

export function notifyActionError(title: string, error: unknown, fallback?: string) {
  LocalizedAlert.alert(title, errorMessage(error, fallback));
}

export function logBackgroundError(context: string, error: unknown) {
  reportAppError(context, error);
  console.warn(`[${context}] background operation failed`);
}

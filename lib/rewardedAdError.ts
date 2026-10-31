import { userFacingErrorMessage } from './errorPresentation';

export function friendlyAdError(error: unknown): string {
  const value = error && typeof error === 'object' ? error as { code?: unknown; message?: unknown } : {};
  const message = typeof error === 'string' ? error : String(value.message ?? '');
  const raw = `${value.code ?? ''} ${message}`.toLowerCase();
  if (/no[-_ ]fill|no ad/.test(raw)) return 'Şu anda gösterilecek reklam bulunamadı. Hakkın harcanmadı; biraz sonra tekrar deneyebilirsin.';
  if (/consent|no form|publisher.s account|account configuration|invalid[-_ ]request|yapılandırılmamış/.test(raw)) return 'Reklam yapılandırması veya izin bilgileri nedeniyle reklam başlatılamadı. Hakkın harcanmadı.';
  if (/network|timeout|internet/.test(raw)) return 'Bağlantı sorunu nedeniyle reklam yüklenemedi. Hakkın harcanmadı; bağlantını kontrol edip tekrar dene.';
  return userFacingErrorMessage(message, 'Reklam şu anda başlatılamadı. Hakkın harcanmadı; biraz sonra tekrar dene.');
}

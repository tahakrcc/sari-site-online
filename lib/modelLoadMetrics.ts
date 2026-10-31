// Device-session aggregates only. No URLs, player IDs, per-event history or network writes.
export type ModelTimingStage = 'download' | 'cache' | 'viewer';
type Timing = { started: number; succeeded: number; failed: number; cancelled: number; totalMs: number; maxMs: number; bytes: number };
const emptyTiming = (): Timing => ({ started: 0, succeeded: 0, failed: 0, cancelled: 0, totalMs: 0, maxMs: 0, bytes: 0 });
const fresh = () => ({ since: Date.now(), sharedRequests: 0, preparationErrors: 0,
  download: emptyTiming(), cache: emptyTiming(), viewer: emptyTiming() });
let stats = fresh();
export const modelMeasurementNow = () => performance.now();
export function recordSharedModelRequest() { stats.sharedRequests++; }
export function recordModelPreparationError() { stats.preparationErrors++; }
export function startModelTiming(stage: ModelTimingStage, startedAt = modelMeasurementNow()) {
  const session = stats;
  const timing = session[stage];
  timing.started++;
  let finished = false;
  return (outcome: 'success' | 'error' | 'cancelled', bytes = 0) => {
    if (finished || session !== stats) return;
    finished = true;
    if (outcome === 'error') { timing.failed++; return; }
    if (outcome === 'cancelled') { timing.cancelled++; return; }
    const duration = Math.max(0, modelMeasurementNow() - startedAt);
    timing.succeeded++;
    timing.totalMs += duration;
    timing.maxMs = Math.max(timing.maxMs, duration);
    timing.bytes += Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  };
}
export function modelLoadMetricsSnapshot() {
  return { ...stats, download: { ...stats.download }, cache: { ...stats.cache }, viewer: { ...stats.viewer } };
}
export function resetModelLoadMetrics() { stats = fresh(); }
export function formatModelLoadMetrics() {
  const s = modelLoadMetricsSnapshot();
  const average = (t: Timing) => t.succeeded ? `${Math.round(t.totalMs / t.succeeded)} ms` : 'Henüz ölçülmedi';
  return [
    'Bu cihazdaki oturum ölçümü; günlük sunucu trafiği değildir. Uygulama yeniden başlatılınca sıfırlanır.',
    `Ölçüm başlangıcı: ${new Date(s.since).toLocaleTimeString('tr-TR')}`,
    `İndirilen: ${(s.download.bytes / 1_000_000).toFixed(2)} MB (${s.download.succeeded} başarılı dosya)`,
    `İlk indirme ve dosya hazırlama: ${average(s.download)}`,
    `Önbellekten dosya hazırlama: ${average(s.cache)} (${s.cache.succeeded} okuma)`,
    `Paylaşılan indirme isteği: ${s.sharedRequests}`,
    `3D hazır olma: ${average(s.viewer)} (${s.viewer.succeeded} görünüm)`,
    `İndirme hatası: ${s.download.failed} · Diğer dosya hazırlama hatası: ${s.preparationErrors}`,
    `3D hatası: ${s.viewer.failed} · Hazır olmadan kapanan görünüm: ${s.viewer.cancelled}`,
    '3D süresi sayfanın yüklenmesinden hazır bildirimine kadardır; dosya hazırlama ve çizimi birlikte içerir. Galeri şehri bu süreye dahil değildir.',
    'İndirme baytları yalnızca başarılı model dosyalarıdır; yarım indirmeler ve ağ protokolü ek yükü dahil değildir.',
  ].join('\n\n');
}

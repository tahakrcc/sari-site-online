// In-memory timings only: no gallery, player, vehicle or advertising identifiers.
export type FlowStage =
  | 'district_metadata'
  | 'district_first_building'
  | 'district_transition'
  | 'album_model_ready'
  | 'album_capture'
  | 'album_save'
  | 'rewarded_ad_consent'
  | 'rewarded_ad_sdk'
  | 'rewarded_ad_intent'
  | 'rewarded_ad_prepare'
  | 'rewarded_ad_load';

type Outcome = 'success' | 'error' | 'cancelled';
type StageStats = { started: number; succeeded: number; failed: number; cancelled: number; samplesMs: number[] };
const stages: FlowStage[] = ['district_metadata', 'district_first_building', 'district_transition', 'album_model_ready', 'album_capture', 'album_save', 'rewarded_ad_consent', 'rewarded_ad_sdk', 'rewarded_ad_intent', 'rewarded_ad_prepare', 'rewarded_ad_load'];
const empty = (): StageStats => ({ started: 0, succeeded: 0, failed: 0, cancelled: 0, samplesMs: [] });
let session = Object.fromEntries(stages.map(stage => [stage, empty()])) as Record<FlowStage, StageStats>;
const now = () => globalThis.performance?.now?.() ?? Date.now();

export function startFlowTiming(stage: FlowStage) {
  const target = session[stage];
  const startedAt = now();
  target.started++;
  let finished = false;
  return (outcome: Outcome) => {
    if (finished || target !== session[stage]) return;
    finished = true;
    if (outcome === 'error') target.failed++;
    else if (outcome === 'cancelled') target.cancelled++;
    else {
      target.succeeded++;
      target.samplesMs.push(Math.max(0, Math.round(now() - startedAt)));
      if (target.samplesMs.length > 50) target.samplesMs.shift();
    }
  };
}

export function flowPerformanceSnapshot() {
  return Object.fromEntries(stages.map(stage => {
    const stats = session[stage];
    const sorted = [...stats.samplesMs].sort((a, b) => a - b);
    return [stage, {
      started: stats.started,
      succeeded: stats.succeeded,
      failed: stats.failed,
      cancelled: stats.cancelled,
      p50Ms: sorted.length ? sorted[Math.ceil(sorted.length * 0.5) - 1] : null,
      p95Ms: sorted.length ? sorted[Math.ceil(sorted.length * 0.95) - 1] : null,
      maxMs: sorted.length ? sorted[sorted.length - 1] : null,
    }];
  })) as Record<FlowStage, { started: number; succeeded: number; failed: number; cancelled: number; p50Ms: number | null; p95Ms: number | null; maxMs: number | null }>;
}

export function resetFlowPerformance() {
  session = Object.fromEntries(stages.map(stage => [stage, empty()])) as Record<FlowStage, StageStats>;
}

export function formatFlowPerformance() {
  const labels: Record<FlowStage, string> = {
    district_metadata: 'İl galerileri',
    district_first_building: 'İlk 3D bina',
    district_transition: 'Galeri geçişi',
    album_model_ready: 'Albüm modeli',
    album_capture: 'Fotoğraf çekimi',
    album_save: 'Albüm kaydı',
    rewarded_ad_consent: 'Reklam izni',
    rewarded_ad_sdk: 'Reklam sistemi',
    rewarded_ad_intent: 'Reklam ödül hazırlığı',
    rewarded_ad_prepare: 'Reklam hazırlığı',
    rewarded_ad_load: 'Reklam yüklemesi',
  };
  const snapshot = flowPerformanceSnapshot();
  return [
    'Yalnız bu cihazın mevcut oturumu. Galeri, araç, oyuncu veya reklam kimliği tutulmaz.',
    ...stages.map(stage => {
      const stat = snapshot[stage];
      return `${labels[stage]}: ${stat.succeeded} başarılı · p50 ${stat.p50Ms ?? '—'} ms · p95 ${stat.p95Ms ?? '—'} ms · ${stat.failed} hata · ${stat.cancelled} iptal`;
    }),
  ].join('\n\n');
}

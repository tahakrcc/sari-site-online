import { expect, it } from 'vitest';
import {
  defaultEngineProfile, engineStep, ENGINE_START_SECONDS, modelAudioTimbre,
  resolvedAudio, synthesizeEngineStart,
} from '../../shared/vehicleAudio';

it('elektrikli yakıt seçimi model adından ve ticari sınıftan önce gelir', () => {
  expect(defaultEngineProfile({ category: 'commercial', fuel: 'Elektrik', model: 'V6' })).toBe('electric');
  expect(defaultEngineProfile({ category: 'commercial', defaultFuel: 'Dizel' })).toBe('heavy');
  expect(defaultEngineProfile({ fuel: 'Dizel' })).toBe('diesel');
});

it('deniz ve arazi araçlarında gövde tipine uygun profili seçer', () => {
  expect(defaultEngineProfile({ category: 'marine', model: 'yacht' })).toBe('heavy');
  expect(defaultEngineProfile({ category: 'marine' })).toBe('compact');
  expect(defaultEngineProfile({ category: 'atv' })).toBe('motorcycle');
  expect(defaultEngineProfile({ category: 'utv' })).toBe('diesel');
});

it('kayıtlı profil ve ses sınırlarını uygular, eski model kimliğini günceller', () => {
  const model = { model3d: 'test', category: 'electric' };
  expect(resolvedAudio(model, { profile: 'diesel', volume: 1.5, modelSlug: 'old' }))
    .toEqual({ profile: 'diesel', volume: 1, modelSlug: 'test' });
  expect(resolvedAudio(model, { volume: -1 }).volume).toBe(0);
  expect(resolvedAudio(model, { volume: NaN })).toEqual({ volume: .65, profile: 'electric', modelSlug: 'test' });
});

it('önizleme için model karakterini tekrar üretir ve farklı modelleri ayırır', () => {
  const first = modelAudioTimbre('sedan');
  expect(modelAudioTimbre('sedan')).toEqual(first);
  expect(modelAudioTimbre('coupe')).not.toEqual(first);
  expect(first.pitch).toBeGreaterThan(0);
});

it('motor önizlemesi belirtilen uzunlukta, taşmasız ve sessiz uçlarla üretilir', () => {
  for (const profile of ['electric','compact'] as const) {
    const samples = synthesizeEngineStart(profile, 8000, 'test');
    expect(samples).toHaveLength(8000 * ENGINE_START_SECONDS);
    expect(samples.every(n => Number.isFinite(n) && Math.abs(n) <= 1)).toBe(true);
    expect(samples.some(n => Math.abs(n) > .05)).toBe(true);
    expect(Math.abs(samples[0])).toBe(0);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(.001);
  }
});

const idle = { rpm: 850, gear: 1, shift: 0, throttle: 0 };
it('vites değişimi bitmeden ikinci geçişe izin vermez', () => {
  const high = engineStep(idle, 'compact', 50, 2, .1);
  expect(high).toMatchObject({ gear: 2, shift: .2, throttle: 1 });
  expect(engineStep(high, 'compact', 0, 0, .1).gear).toBe(2);
  expect(engineStep({ ...high, shift: 0 }, 'compact', 0, 0, .1).gear).toBe(1);
});

it('elektrikli araçta vites sabit kalır ve negatif zaman adımı devri değiştirmez', () => {
  expect(engineStep(idle, 'electric', 80, 1, .5).gear).toBe(1);
  expect(engineStep(idle, 'electric', 10, -1, -1)).toEqual(idle);
  expect(engineStep(idle, 'compact', -10, .5, .5)).toEqual(engineStep(idle, 'compact', 10, .5, .1));
});

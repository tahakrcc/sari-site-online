import { describe, expect, test } from 'vitest';
import { tutorialStage } from '../shared/tutorial';
const form = { vehicleId: '', photos: 0 };
const completed = (...steps: string[]) => new Set(steps.map(s => `onboarding.${s}`));
describe('rehberin gerçek işlem sırası', () => {
  test('öneriyi geçmek veya incelemek araç alınmış sayılmaz', () => {
    expect(tutorialStage(completed('welcome'), false, false, form)).toBe('market');
    expect(tutorialStage(completed('welcome', 'market'), false, true, form)).toBe('waiting');
  });
  test('mevcut araç satın alma adımını atlar', () => {
    expect(tutorialStage(completed('welcome'), true, false, form)).toBe('sell');
  });
  test('seçim, fotoğraf ve fiyat sırası korunur; yayın tıklaması tamamlanma değildir', () => {
    const steps = completed('welcome', 'sell');
    expect(tutorialStage(steps, true, true, form)).toBe('vehicle');
    expect(tutorialStage(steps, true, true, { vehicleId: 'V', photos: 0 })).toBe('photos');
    expect(tutorialStage(steps, true, true, { vehicleId: 'V', photos: 1 })).toBe('price');
    steps.add('onboarding.price');
    expect(tutorialStage(steps, true, true, { vehicleId: 'V', photos: 1 })).toBe('publish');
    steps.add('onboarding.publish');
    expect(tutorialStage(steps, false, false, form)).toBe('done');
  });
});

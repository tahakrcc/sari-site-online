import { describe, expect, it } from 'vitest';

import { firstCreateListingError, type CreateListingDraftValidation } from './create-listing-validation';

const complete: CreateListingDraftValidation = {
  hasVehicle: true,
  title: 'Temiz araç',
  location: 'Adana, Seyhan',
  price: 1_000_000,
  description: 'Bakımları düzenli olarak yapılmıştır.',
  photoCount: 1,
  hasDamage: false,
  declarationLoading: false,
};

describe('ilan oluşturma doğrulaması', () => {
  it.each([
    [{ hasVehicle: false }, 'vehicle'],
    [{ title: ' ' }, 'title'],
    [{ location: '' }, 'location'],
    [{ price: 0 }, 'price'],
    [{ description: 'kısa' }, 'description'],
    [{ photoCount: 0 }, 'photos'],
    [{ hasDamage: true }, 'condition'],
    [{ declarationLoading: true }, 'condition'],
  ] as const)('ilk eksik alanı sırayla bulur', (change, field) => {
    expect(firstCreateListingError({ ...complete, ...change })?.field).toBe(field);
  });

  it('eksiksiz ilanı kabul eder', () => {
    expect(firstCreateListingError(complete)).toBeNull();
  });
});

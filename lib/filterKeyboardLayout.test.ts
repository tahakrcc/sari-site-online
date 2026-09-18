import { describe, expect, it } from 'vitest';

import { getFilterKeyboardLayout } from './filterKeyboardLayout';

describe('getFilterKeyboardLayout', () => {
  it('iOS klavyesinde filtre çekmecesini yukarı taşır', () => {
    expect(getFilterKeyboardLayout('ios')).toEqual({
      avoidanceEnabled: true,
      avoidanceBehavior: 'padding',
      dismissMode: 'interactive',
    });
  });

  it('Android resize davranışının üstüne ikinci kez boşluk eklemez', () => {
    expect(getFilterKeyboardLayout('android')).toEqual({
      avoidanceEnabled: false,
      avoidanceBehavior: undefined,
      dismissMode: 'on-drag',
    });
  });
});

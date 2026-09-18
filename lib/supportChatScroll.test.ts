import { describe, expect, it } from 'vitest';

import { isSupportChatNearEnd, shouldFollowSupportMessages } from './supportChatScroll';

describe('destek konuşması otomatik kaydırma kuralları', () => {
  it('son mesaja yakın konumu takipte sayar', () => {
    expect(isSupportChatNearEnd({ contentOffsetY: 628, contentHeight: 1_000, viewportHeight: 320 })).toBe(true);
  });

  it('eski mesajları okuyan kullanıcıyı sona çekmez', () => {
    expect(isSupportChatNearEnd({ contentOffsetY: 200, contentHeight: 1_000, viewportHeight: 320 })).toBe(false);
    expect(shouldFollowSupportMessages({ previousCount: 8, nextCount: 9, wasNearEnd: false })).toBe(false);
  });

  it('sona yakınken gelen yeni mesajı takip eder', () => {
    expect(shouldFollowSupportMessages({ previousCount: 8, nextCount: 9, wasNearEnd: true })).toBe(true);
  });

  it('mesaj sayısı değişmediyse gereksiz kaydırma yapmaz', () => {
    expect(shouldFollowSupportMessages({ previousCount: 8, nextCount: 8, wasNearEnd: true })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import {
  KEYBOARD_FOCUS_GAP,
  MINIMUM_BOTTOM_SPACE,
  getKeyboardSafeLayout,
} from './keyboard-safe-layout';

describe('getKeyboardSafeLayout', () => {
  it('uses regular form spacing on a typical phone', () => {
    expect(getKeyboardSafeLayout({
      width: 393,
      height: 873,
      fontScale: 1,
      bottomInset: 24,
    })).toEqual({
      compact: false,
      horizontalPadding: 16,
      verticalPadding: 20,
      focusGap: KEYBOARD_FOCUS_GAP,
      footerBottomPadding: 24,
      footerOpenedOffset: 8,
    });
  });

  it('reduces non-essential spacing on short and narrow screens', () => {
    const layout = getKeyboardSafeLayout({
      width: 320,
      height: 568,
      fontScale: 1,
      bottomInset: 0,
    });

    expect(layout.compact).toBe(true);
    expect(layout.horizontalPadding).toBe(12);
    expect(layout.verticalPadding).toBe(12);
    expect(layout.footerBottomPadding).toBe(MINIMUM_BOTTOM_SPACE);
  });

  it('uses compact vertical spacing when system text is large', () => {
    expect(getKeyboardSafeLayout({
      width: 412,
      height: 915,
      fontScale: 1.3,
      bottomInset: 16,
    }).compact).toBe(true);
  });

  it('keeps the same visible gap above the keyboard for every safe inset', () => {
    for (const bottomInset of [0, 8, 24, 34, 48]) {
      const layout = getKeyboardSafeLayout({
        width: 393,
        height: 873,
        fontScale: 1,
        bottomInset,
      });

      expect(layout.footerBottomPadding - layout.footerOpenedOffset)
        .toBe(KEYBOARD_FOCUS_GAP);
    }
  });
});

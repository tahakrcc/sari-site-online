export const KEYBOARD_FOCUS_GAP = 16;
export const MINIMUM_BOTTOM_SPACE = 12;

export type KeyboardSafeLayoutInput = {
  width: number;
  height: number;
  fontScale: number;
  bottomInset: number;
};

export type KeyboardSafeLayout = {
  compact: boolean;
  horizontalPadding: number;
  verticalPadding: number;
  focusGap: number;
  footerBottomPadding: number;
  footerOpenedOffset: number;
};

/**
 * Keeps form spacing predictable on short Android screens and with large text.
 * This is deliberately based on available space, not device brands or models.
 */
export function getKeyboardSafeLayout({
  width,
  height,
  fontScale,
  bottomInset,
}: KeyboardSafeLayoutInput): KeyboardSafeLayout {
  const compactWidth = width <= 360;
  const compact = height <= 700 || fontScale >= 1.3;
  const footerBottomPadding = Math.max(bottomInset, MINIMUM_BOTTOM_SPACE);

  return {
    compact,
    horizontalPadding: compactWidth ? 12 : 16,
    verticalPadding: compact ? 12 : 20,
    focusGap: KEYBOARD_FOCUS_GAP,
    footerBottomPadding,
    // Cancel the closed-state safe-area padding while retaining a stable gap
    // between a sticky action and the open keyboard.
    footerOpenedOffset: footerBottomPadding - KEYBOARD_FOCUS_GAP,
  };
}

export type FilterKeyboardLayout = {
  avoidanceEnabled: boolean;
  avoidanceBehavior: 'padding' | undefined;
  dismissMode: 'interactive' | 'on-drag';
};

export function getFilterKeyboardLayout(platform: string): FilterKeyboardLayout {
  const isIOS = platform === 'ios';
  return {
    avoidanceEnabled: isIOS,
    avoidanceBehavior: isIOS ? 'padding' : undefined,
    dismissMode: isIOS ? 'interactive' : 'on-drag',
  };
}

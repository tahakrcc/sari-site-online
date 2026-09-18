export type MaleAvatarStyle = 'driver' | 'racer' | 'dealer' | 'mechanic' | 'collector' | 'navigator';
export type FemaleAvatarStyle = 'driver_female' | 'racer_female' | 'dealer_female' | 'mechanic_female' | 'collector_female' | 'navigator_female';
export type BaseAvatarStyle = MaleAvatarStyle | FemaleAvatarStyle | 'admin';
export type AvatarStyle = BaseAvatarStyle | `vehicle:${string}`;

export const AVATAR_PAIRS: Record<MaleAvatarStyle, FemaleAvatarStyle> = {
  driver: 'driver_female',
  racer: 'racer_female',
  dealer: 'dealer_female',
  mechanic: 'mechanic_female',
  collector: 'collector_female',
  navigator: 'navigator_female',
};

export const AVATAR_STYLES: BaseAvatarStyle[] = [
  'driver', 'driver_female',
  'racer', 'racer_female',
  'dealer', 'dealer_female',
  'mechanic', 'mechanic_female',
  'collector', 'collector_female',
  'navigator', 'navigator_female',
  'admin',
];

export const LEVEL_AVATAR_UNLOCKS: { style: BaseAvatarStyle; level: number }[] = [
  { style: 'driver', level: 1 },
  { style: 'racer', level: 5 },
  { style: 'mechanic', level: 10 },
  { style: 'navigator', level: 15 },
];

export function unlockedAvatarsForLevel(level: number): AvatarStyle[] {
  return expandAvatarPairs(LEVEL_AVATAR_UNLOCKS.filter((unlock) => level >= unlock.level).map((unlock) => unlock.style));
}

export function mergeAvatarUnlocks(...groups: (readonly string[] | undefined)[]): AvatarStyle[] {
  const unlocked = new Set<string>(expandAvatarPairs(['driver']));
  groups.forEach((group) => expandAvatarPairs(group ?? []).forEach((style) => unlocked.add(style)));
  return [...AVATAR_STYLES.filter((style) => unlocked.has(style)), ...[...unlocked].filter((style) => style.startsWith('vehicle:')).sort()] as AvatarStyle[];
}

export function isFemaleAvatar(style?: string): style is FemaleAvatarStyle {
  return Boolean(style?.endsWith('_female'));
}

function expandAvatarPairs(styles: readonly string[]): AvatarStyle[] {
  const expanded = new Set<AvatarStyle>();
  for (const style of styles) {
    if (!isAvatarStyle(style)) continue;
    expanded.add(style);
    if (style.startsWith('vehicle:') || style === 'admin') continue;
    if (isFemaleAvatar(style)) {
      const male = style.replace('_female', '') as MaleAvatarStyle;
      expanded.add(male);
    } else {
      expanded.add(AVATAR_PAIRS[style as MaleAvatarStyle]);
    }
  }
  return [...expanded];
}

export function isAvatarStyle(style: string): style is AvatarStyle {
  return AVATAR_STYLES.includes(style as BaseAvatarStyle) || /^vehicle:[a-zA-Z0-9_-]{3,80}$/.test(style);
}

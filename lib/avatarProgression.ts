export type BaseAvatarStyle = 'driver' | 'racer' | 'dealer' | 'mechanic' | 'collector' | 'navigator' | 'admin';
export type AvatarStyle = BaseAvatarStyle | `vehicle:${string}`;

export const AVATAR_STYLES: BaseAvatarStyle[] = ['driver', 'racer', 'dealer', 'mechanic', 'collector', 'navigator', 'admin'];

export const LEVEL_AVATAR_UNLOCKS: { style: BaseAvatarStyle; level: number }[] = [
  { style: 'driver', level: 1 },
  { style: 'racer', level: 5 },
  { style: 'mechanic', level: 10 },
  { style: 'navigator', level: 15 },
];

export function unlockedAvatarsForLevel(level: number): AvatarStyle[] {
  return LEVEL_AVATAR_UNLOCKS.filter((unlock) => level >= unlock.level).map((unlock) => unlock.style);
}

export function mergeAvatarUnlocks(...groups: (readonly string[] | undefined)[]): AvatarStyle[] {
  const unlocked = new Set<string>(['driver']);
  groups.forEach((group) => group?.forEach((style) => { if (isAvatarStyle(style)) unlocked.add(style); }));
  return [...AVATAR_STYLES.filter((style) => unlocked.has(style)), ...[...unlocked].filter((style) => style.startsWith('vehicle:')).sort()] as AvatarStyle[];
}

export function isAvatarStyle(style: string): style is AvatarStyle {
  return AVATAR_STYLES.includes(style as BaseAvatarStyle) || /^vehicle:[a-zA-Z0-9_-]{3,80}$/.test(style);
}

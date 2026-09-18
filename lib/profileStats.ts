export function followerCountForDisplay(followerCount: number): number {
  return Math.max(0, Math.trunc(followerCount));
}

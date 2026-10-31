/** Preserve the visible match across reactive updates; if removed, use its next neighbour. */
export function dailyDuelFeedIndex(ids: readonly string[], selectedId: string | null, previousIndex: number) {
  const retained = selectedId === null ? -1 : ids.indexOf(selectedId);
  return retained >= 0 ? retained : Math.max(0, Math.min(previousIndex, ids.length - 1));
}

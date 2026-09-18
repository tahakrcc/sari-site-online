export type SupportChatScrollMetrics = {
  contentOffsetY: number;
  contentHeight: number;
  viewportHeight: number;
};

export const SUPPORT_CHAT_END_THRESHOLD = 72;

export function isSupportChatNearEnd(
  metrics: SupportChatScrollMetrics,
  threshold = SUPPORT_CHAT_END_THRESHOLD,
): boolean {
  const remaining = metrics.contentHeight - metrics.viewportHeight - metrics.contentOffsetY;
  return remaining <= threshold;
}

export function shouldFollowSupportMessages({
  previousCount,
  nextCount,
  wasNearEnd,
}: {
  previousCount: number;
  nextCount: number;
  wasNearEnd: boolean;
}): boolean {
  return nextCount > previousCount && wasNearEnd;
}

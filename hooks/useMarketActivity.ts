import { useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { MarketActivityItem } from '@/types/activity';

// Global canlı piyasa akışı (Convex): tüm oyuncuların satış ve yeni ilanları.
export function useMarketActivity(): MarketActivityItem[] {
  return (useQuery(api.activity.recent) ?? []) as unknown as MarketActivityItem[];
}

export function formatRelativeActivityTime(occurredAt: string, now: number) {
  const elapsedSeconds = Math.max(0, Math.floor((now - Date.parse(occurredAt)) / 1000));
  if (elapsedSeconds < 10) return 'şimdi';
  if (elapsedSeconds < 60) return `${elapsedSeconds} sn önce`;
  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

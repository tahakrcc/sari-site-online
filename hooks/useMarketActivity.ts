import { useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { MarketActivityItem } from '@/types/activity';

// Global canlı piyasa akışı (Convex): tüm oyuncuların satış ve yeni ilanları.
export function useMarketActivity(enabled = true): MarketActivityItem[] {
  return (useQuery(api.activity.recent, enabled ? {} : 'skip') ?? []) as unknown as MarketActivityItem[];
}

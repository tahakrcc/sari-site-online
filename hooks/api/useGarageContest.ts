import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { useUtcWeekRefreshKey } from '@/hooks/useClockRefresh';

export function useCurrentGarageContest() {
  const weekStart = useUtcWeekRefreshKey();
  return useQuery(api.garageContest.current, { weekStart });
}

// `enabled=false` ile sorgu hiç gönderilmez; liste ekranları kazananı bir kez
// okuyup kartlara prop geçtiğinde her kartın ayrı abonelik açmasını önler.
export function usePreviousGarageContestWinner(enabled: boolean = true) {
  return useQuery(api.garageContest.previousWinner, enabled ? {} : 'skip');
}

export function useGarageContestEntries(initialNumItems = 20) {
  const weekStart = useUtcWeekRefreshKey();
  const { results, status, loadMore } = usePaginatedQuery(api.garageContest.entriesPaged, { weekStart }, { initialNumItems });
  return { entries: results, status, loadMore, canLoadMore: status === 'CanLoadMore' };
}

export function useGarageContestMutations() {
  const joinContest = useMutation(api.garageContest.join);
  const voteInContest = useMutation(api.garageContest.vote);
  return { joinContest, voteInContest };
}

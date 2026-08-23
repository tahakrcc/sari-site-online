import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useCurrentGarageContest() {
  return useQuery(api.garageContest.current, {});
}

export function usePreviousGarageContestWinner() {
  return useQuery(api.garageContest.previousWinner);
}

export function useGarageContestEntries(initialNumItems = 20) {
  const { results, status, loadMore } = usePaginatedQuery(api.garageContest.entriesPaged, {}, { initialNumItems });
  return { entries: results, status, loadMore, canLoadMore: status === 'CanLoadMore' };
}

export function useGarageContestMutations() {
  const joinContest = useMutation(api.garageContest.join);
  const voteInContest = useMutation(api.garageContest.vote);
  return { joinContest, voteInContest };
}

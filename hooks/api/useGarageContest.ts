import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

export function useCurrentGarageContest() {
  return useQuery(api.garageContest.current);
}

export function usePreviousGarageContestWinner() {
  return useQuery(api.garageContest.previousWinner);
}

export function useGarageContestMutations() {
  const joinContest = useMutation(api.garageContest.join);
  const voteInContest = useMutation(api.garageContest.vote);
  return { joinContest, voteInContest };
}

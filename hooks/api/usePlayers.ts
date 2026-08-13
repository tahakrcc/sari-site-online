import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function usePublicProfile(playerId?: string) {
  return useQuery(api.players.publicProfile, playerId ? { playerId: playerId as any } : 'skip');
}

export function useMe() {
  return useQuery(api.players.me);
}

export function usePlayerGalleries() {
  return useQuery(api.players.galleries) ?? [];
}

export function usePlayerMutations() {
  const sync = useMutation(api.players.syncAchievements);
  return { sync };
}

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

export const useEnsureProfileMutation = () => useMutation(api.players.ensureProfile);
export const useSyncAchievementsMutation = () => useMutation(api.players.syncAchievements);
export const useUpdateProfileMutation = () => useMutation(api.players.updateProfile);
export const useToggleFollowMutation = () => useMutation(api.players.toggleFollow);
export const useToggleShowcaseMutation = () => useMutation(api.players.toggleShowcase);
export const useSelectFrameMutation = () => useMutation(api.players.selectFrame);

export function useGalleryProfileMutations() {
  const createGallery = useMutation(api.players.createGallery);
  const updateGallery = useMutation(api.players.updateGallery);
  return { createGallery, updateGallery };
}

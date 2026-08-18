import { useQuery, useMutation, useAction } from 'convex/react';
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

export function usePlayerGalleriesState() {
  const galleries = useQuery(api.players.galleries);
  return { items: galleries ?? [], isLoading: galleries === undefined };
}

export function usePlayerDirectoryState() {
  const players = useQuery(api.players.directory);
  return { items: players ?? [], isLoading: players === undefined };
}

export function usePlayerConnections(playerId?: string) {
  return useQuery(api.players.connections, playerId ? { playerId: playerId as any } : 'skip');
}

export function useMyBlockedPlayers() {
  const items = useQuery(api.players.myBlockedPlayers);
  return { items: items ?? [], isLoading: items === undefined };
}

export const useEnsureProfileMutation = () => useMutation(api.players.ensureProfile);
export const useDeleteAccountMutation = () => useMutation(api.players.deleteAccount);
export const useUpdatePreferencesMutation = () => useMutation(api.players.updatePreferences);
export const useCompleteTutorialStepMutation = () => useMutation(api.players.completeTutorialStep);
export const useResetTutorialMutation = () => useMutation(api.players.resetTutorial);
export const useSyncAchievementsMutation = () => useMutation(api.players.syncAchievements);
export const useUpdateProfileMutation = () => useMutation(api.players.updateProfile);
export const useToggleFollowMutation = () => useMutation(api.players.toggleFollow);
export const useToggleBlockMutation = () => useMutation(api.players.toggleBlock);
export const useToggleShowcaseMutation = () => useMutation(api.players.toggleShowcase);
export const useShowcaseCapacity = () => useQuery(api.players.showcaseCapacity);
export const useSelectFrameMutation = () => useMutation(api.players.selectFrame);
export const useSelectAvatarMutation = () => useMutation(api.players.selectAvatar);
export const useChangePasswordAction = () => useAction(api.players.changePassword);

export function useGalleryProfileMutations() {
  const createGallery = useMutation(api.players.createGallery);
  const updateGallery = useMutation(api.players.updateGallery);
  const migrateLegacyGalleryFlag = useMutation(api.players.migrateLegacyGalleryFlag);
  const purchaseGalleryCustomization = useMutation(api.players.purchaseGalleryCustomization);
  const toggleGalleryCustomization = useMutation(api.players.toggleGalleryCustomization);
  return { createGallery, updateGallery, migrateLegacyGalleryFlag, purchaseGalleryCustomization, toggleGalleryCustomization };
}

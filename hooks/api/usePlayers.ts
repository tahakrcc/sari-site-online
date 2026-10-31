import { useQuery, useMutation, useAction, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useIstanbulWeekRefreshKey } from '@/hooks/useClockRefresh';

export function usePublicProfile(playerId?: string) {
  return useQuery(api.players.publicProfile, playerId ? { playerId: playerId as any } : 'skip');
}

export function useMe() {
  return useQuery(api.players.me);
}

export function usePlayerGalleries() {
  return usePaginatedQuery(api.players.galleriesPaged, {}, { initialNumItems: 40 }).results;
}

export function usePlayerGalleriesState(city?: string, enabled = true, search = '', pageSize = 30) {
  const result = usePaginatedQuery(api.players.galleriesPaged, enabled ? { ...(city ? { city } : {}), ...(search.trim() ? { search: search.trim() } : {}) } : "skip", { initialNumItems: pageSize });
  return {
    items: result.results ?? [],
    isLoading: result.status === 'LoadingFirstPage',
    canLoadMore: result.status === 'CanLoadMore',
    isLoadingMore: result.status === 'LoadingMore',
    loadMore: () => result.loadMore(pageSize),
  };
}

export function usePlayerDirectoryState(searchText = '', canBrowse = false) {
  const text = searchText.trim();
  const directory = usePaginatedQuery(api.players.directoryPaged, !text && canBrowse ? {} : 'skip', { initialNumItems: 30 });
  const search = usePaginatedQuery(api.players.directorySearchPaged, text.length >= 2 ? { text } : 'skip', { initialNumItems: 30 });
  const result = text ? search : directory;
  const total = useQuery(api.players.directoryTotal, canBrowse ? {} : 'skip');
  const enabled = text.length >= 2 || (!text && canBrowse);
  return {
    items: enabled ? result.results ?? [] : [],
    total,
    isLoading: enabled && result.status === 'LoadingFirstPage',
    canLoadMore: enabled && result.status === 'CanLoadMore',
    isLoadingMore: enabled && result.status === 'LoadingMore',
    loadMore: () => { if (enabled) result.loadMore(30); },
  };
}

export function usePlayerConnections(playerId?: string) {
  return useQuery(api.players.connections, playerId ? { playerId: playerId as any } : 'skip');
}

export function usePlayerConnectionsPage(playerId: string | undefined, direction: 'followers' | 'following') {
  const result = usePaginatedQuery(
    api.players.connectionsPaged,
    playerId ? { playerId: playerId as any, direction } : 'skip',
    { initialNumItems: 30 },
  );
  return {
    items: result.results ?? [],
    isLoading: result.status === 'LoadingFirstPage',
    canLoadMore: result.status === 'CanLoadMore',
    isLoadingMore: result.status === 'LoadingMore',
    loadMore: () => result.loadMore(30),
  };
}

export function useMyBlockedPlayers() {
  const result = usePaginatedQuery(api.players.myBlockedPlayersPaged, {}, { initialNumItems: 30 });
  return {
    items: result.results ?? [],
    isLoading: result.status === 'LoadingFirstPage',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(30),
  };
}

export const useEnsureProfileMutation = () => useMutation(api.players.ensureProfile);
export const useDeleteAccountMutation = () => useMutation(api.players.requestAccountDeletion);
export const useRestoreAccountMutation = () => useMutation(api.players.restoreAccount);
export const useUpdatePreferencesMutation = () => useMutation(api.players.updatePreferences);
export const useCompleteTutorialStepMutation = () => useMutation(api.players.completeTutorialStep);
export const useSetTutorialModeMutation = () => useMutation(api.players.setTutorialMode);
export const useResetTutorialMutation = () => useMutation(api.players.resetTutorial);
export const useSyncAchievementsMutation = () => useMutation(api.players.syncAchievements);
export const useUpdateProfileMutation = () => useMutation(api.players.updateProfile);
export const useToggleFollowMutation = () => useMutation(api.players.toggleFollow);
export const useToggleBlockMutation = () => useMutation(api.players.toggleBlock);
export const useToggleShowcaseMutation = () => useMutation(api.players.toggleShowcase);
export const useSetShowcasePhotoMutation = () => useMutation(api.vehicles.setShowcasePhoto);
export const useShowcaseCapacity = () => useQuery(api.players.showcaseCapacity);
export const useSelectFrameMutation = () => useMutation(api.players.selectFrame);
export const useSelectBadgeMutation = () => useMutation(api.players.selectBadge);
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

export const useRegisterPushTokenMutation = () => useMutation(api.players.registerPushToken);
export const useUnregisterPushTokenMutation = () => useMutation(api.players.unregisterPushToken);
export const useClearMyPushTokensMutation = () => useMutation(api.players.clearMyPushTokens);

export function useLeaderboard() {
  // Hafta penceresi (istanbulWeekWindow) Pazartesi 00:00 İstanbul'da devrilir; refreshKey
  // değişince sorgu yeniden abone olur (query içi Date.now() reaktif değildir).
  const refreshKey = useIstanbulWeekRefreshKey();
  return useQuery(api.weeklyLeaderboard.leaderboard, { refreshKey });
}

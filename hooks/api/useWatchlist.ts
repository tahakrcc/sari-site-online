import { usePaginatedQuery, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyFavorites() {
  return usePaginatedQuery(api.watchlist.myFavoritesPaged, {}, { initialNumItems: 100 }).results;
}

export function useIsFavoriteListing(listingGameId?: string, knownState?: boolean, enabled = true) {
  const queriedState = useQuery(
    api.watchlist.isFavorite,
    enabled && listingGameId && knownState === undefined ? { listingGameId } : 'skip',
  );
  return knownState ?? queriedState ?? false;
}

export function useMyAlerts() {
  return usePaginatedQuery(api.watchlist.myAlertsPaged, {}, { initialNumItems: 100 }).results;
}

// Tek ilanın fiyat alarmı — tüm alarm listesini indirmeden hedefli okur.
export function useMyPriceAlertForListing(listingGameId?: string) {
  return useQuery(api.watchlist.myPriceAlertForListing, listingGameId ? { listingGameId } : 'skip');
}

export function useWatchlistState() {
  const favorites = usePaginatedQuery(api.watchlist.myFavoritesPaged, {}, { initialNumItems: 30 });
  const alerts = usePaginatedQuery(api.watchlist.myAlertsPaged, {}, { initialNumItems: 30 });
  return {
    favorites: favorites.results,
    alerts: alerts.results,
    isLoading: favorites.status === 'LoadingFirstPage' || alerts.status === 'LoadingFirstPage',
    canLoadMore: favorites.status === 'CanLoadMore' || alerts.status === 'CanLoadMore',
    loadMore: () => {
      if (favorites.status === 'CanLoadMore') favorites.loadMore(30);
      if (alerts.status === 'CanLoadMore') alerts.loadMore(30);
    },
  };
}

export function useWatchlistMutations() {
  const toggleFavorite = useMutation(api.watchlist.toggleFavorite);
  const setPriceAlert = useMutation(api.watchlist.setPriceAlert);
  return { toggleFavorite, setPriceAlert };
}

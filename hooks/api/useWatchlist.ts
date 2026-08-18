import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyFavorites() {
  return useQuery(api.watchlist.myFavorites) ?? [];
}

export function useMyAlerts() {
  return useQuery(api.watchlist.myAlerts) ?? [];
}

export function useWatchlistState() {
  const favorites = useQuery(api.watchlist.myFavorites);
  const alerts = useQuery(api.watchlist.myAlerts);
  return { favorites: favorites ?? [], alerts: alerts ?? [], isLoading: favorites === undefined || alerts === undefined };
}

export function useWatchlistMutations() {
  const toggleFavorite = useMutation(api.watchlist.toggleFavorite);
  const setPriceAlert = useMutation(api.watchlist.setPriceAlert);
  return { toggleFavorite, setPriceAlert };
}

import { useAction, useMutation, usePaginatedQuery, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

export function useAdminOverview() {
  return useQuery(api.adminPanel.overview, {});
}

export function useAdminPlayers(search: string) {
  return useQuery(api.adminPanel.players, { search: search.trim() || undefined });
}

export function useAdminPlayerDetail(playerId?: string) {
  return useQuery(api.adminPanel.playerDetail, playerId ? { playerId: playerId as Id<'players'> } : 'skip');
}

export function useAdminTransactions(filters: { buyerId?: string; sellerId?: string; listingGameId?: string; vehicleGameId?: string } = {}) {
  return usePaginatedQuery(api.adminOperations.transactionsPaged, {
    buyerId: filters.buyerId as Id<'players'> | undefined,
    sellerId: filters.sellerId as Id<'players'> | undefined,
    listingGameId: filters.listingGameId || undefined,
    vehicleGameId: filters.vehicleGameId || undefined,
  }, { initialNumItems: 30 });
}

export function useAdminPlayerGarage(playerId?: string) {
  return usePaginatedQuery(api.adminOperations.playerGaragePaged, playerId ? { playerId: playerId as Id<'players'> } : 'skip', { initialNumItems: 30 });
}

export function useAdminPlayerTransactions(playerId: string | undefined, side: 'buyer' | 'seller') {
  return useAdminTransactions(playerId ? (side === 'buyer' ? { buyerId: playerId } : { sellerId: playerId }) : {});
}

export function useAdminCatalogOptions() {
  return useQuery(api.adminOperations.catalogOptions, {});
}

export function useAdminAuditLog() {
  return useQuery(api.adminPanel.auditLog);
}

export function useAdminSystemStats() {
  return useQuery(api.adminPanel.getSystemStats);
}

export function useGrantableVehicles(search: string) {
  return useQuery(api.adminPanel.grantableVehicles, { search: search.trim() || undefined });
}

export function useAdminPanelMutations() {
  const grantCash = useMutation(api.adminPanel.grantCash);
  const grantXp = useMutation(api.adminPanel.grantXp);
  const setLevel = useMutation(api.adminPanel.setLevel);
  const addVehicleToGarage = useMutation(api.adminOperations.addVehicleToGarage);
  const archiveGarageVehicle = useMutation(api.adminOperations.archiveGarageVehicle);
  const setRole = useAction(api.adminMfa.setRole);
  const broadcast = useMutation(api.adminPanel.broadcast);
  const removeListing = useMutation(api.adminPanel.removeListing);
  const systemBuyListing = useMutation(api.adminPanel.systemBuyListing);
  const banPlayer = useMutation(api.adminPanel.banPlayer);
  return { grantCash, grantXp, setLevel, addVehicleToGarage, archiveGarageVehicle, setRole, broadcast, removeListing, systemBuyListing, banPlayer };
}

export function useAdminListings(search: string, brand: string, sort: 'newest' | 'oldest') {
  return useQuery(api.adminPanel.adminListings, { search: search.trim() || undefined, brand, sort });
}

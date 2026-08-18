import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

export function useAdminOverview() {
  return useQuery(api.adminPanel.overview);
}

export function useAdminPlayers(search: string) {
  return useQuery(api.adminPanel.players, { search: search.trim() || undefined });
}

export function useAdminPlayerDetail(playerId?: string) {
  return useQuery(api.adminPanel.playerDetail, playerId ? { playerId: playerId as Id<'players'> } : 'skip');
}

export function useAdminAuditLog() {
  return useQuery(api.adminPanel.auditLog);
}

export function useGrantableVehicles(search: string) {
  return useQuery(api.adminPanel.grantableVehicles, { search: search.trim() || undefined });
}

export function useAdminPanelMutations() {
  const grantCash = useMutation(api.adminPanel.grantCash);
  const grantXp = useMutation(api.adminPanel.grantXp);
  const setLevel = useMutation(api.adminPanel.setLevel);
  const grantVehicle = useMutation(api.adminPanel.grantVehicle);
  const setRole = useMutation(api.adminPanel.setRole);
  const broadcast = useMutation(api.adminPanel.broadcast);
  return { grantCash, grantXp, setLevel, grantVehicle, setRole, broadcast };
}

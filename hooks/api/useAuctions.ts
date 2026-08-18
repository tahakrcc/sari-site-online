import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { VehicleAuction } from '@/types/auction';

export function useAuctions(): VehicleAuction[] {
  const auctions = useQuery(api.auctions.list);
  return (auctions ?? []) as unknown as VehicleAuction[];
}

export function useAuctionsState() {
  const auctions = useQuery(api.auctions.list);
  return { items: (auctions ?? []) as unknown as VehicleAuction[], isLoading: auctions === undefined };
}

export function useAuction(id?: string): VehicleAuction | null | undefined {
  const auction = useQuery(api.auctions.get, id ? { gameId: id } : 'skip');
  return auction as unknown as VehicleAuction | null | undefined;
}

export function useAuctionMutations() {
  const placeBid = useMutation(api.auctions.placeBid);
  const settle = useMutation(api.auctions.settle);
  
  return { placeBid, settle };
}

import { useEffect, useMemo } from 'react';
import { usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useOnlineMutation } from '@/hooks/useOnlineMutation';
import type { TradeOffer, TradeVehicleCandidate } from '@/types/trade';

function mapOffer(offer: any): TradeOffer {
  return {
    ...offer,
    id: String(offer.id ?? offer._id),
    expiresAt: new Date(offer.expiresAt).toISOString(),
    createdAt: new Date(offer.createdAt).toISOString(),
    updatedAt: new Date(offer.updatedAt).toISOString(),
    events: (offer.events ?? []).map((event: any) => ({
      ...event,
      createdAt: new Date(event.createdAt).toISOString(),
    })),
  };
}

export function useTradeOffersForListing(listingGameId?: string) {
  const result = useQuery(api.tradeOffers.forListing, listingGameId ? { listingGameId } : 'skip');
  return { items: (result ?? []).map(mapOffer), isLoading: result === undefined };
}

export function useMyTradeOffersState() {
  const proposer = usePaginatedQuery(api.tradeOffers.mineAsProposerPaged, {}, { initialNumItems: 30 });
  const recipient = usePaginatedQuery(api.tradeOffers.mineAsRecipientPaged, {}, { initialNumItems: 30 });
  useEffect(() => {
    if (proposer.status === 'CanLoadMore' && proposer.results.length === 0) proposer.loadMore(30);
  }, [proposer.status, proposer.results.length, proposer.loadMore]);
  useEffect(() => {
    if (recipient.status === 'CanLoadMore' && recipient.results.length === 0) recipient.loadMore(30);
  }, [recipient.status, recipient.results.length, recipient.loadMore]);
  const items = useMemo(() => {
    const unique = new Map<string, TradeOffer>();
    [...proposer.results, ...recipient.results].map(mapOffer).forEach((offer) => unique.set(offer.id, offer));
    return [...unique.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [proposer.results, recipient.results]);
  return {
    items,
    isLoading: proposer.status === 'LoadingFirstPage' || recipient.status === 'LoadingFirstPage',
    isLoadingMore: proposer.status === 'LoadingMore' || recipient.status === 'LoadingMore',
    canLoadMore: proposer.status === 'CanLoadMore' || recipient.status === 'CanLoadMore',
    loadMore: () => {
      if (proposer.status === 'CanLoadMore') proposer.loadMore(30);
      if (recipient.status === 'CanLoadMore') recipient.loadMore(30);
    },
  };
}

export function useTradeVehicleCandidates(
  listingGameId?: string,
  query = '',
  sort: 'newest' | 'valueHigh' | 'valueLow' = 'newest',
) {
  const result = usePaginatedQuery(
    api.tradeOffers.myEligibleVehiclesPaged,
    listingGameId ? { listingGameId, query: query.trim() || undefined } : 'skip',
    { initialNumItems: 24 },
  );
  const shouldScanRemainingPages = Boolean(query.trim()) || sort !== 'newest';
  useEffect(() => {
    if (result.status !== 'CanLoadMore') return;
    if (result.results.length === 0 || shouldScanRemainingPages) result.loadMore(24);
  }, [result.status, result.results.length, result.loadMore, shouldScanRemainingPages]);
  const items = useMemo(() => {
    const candidates = [...result.results] as TradeVehicleCandidate[];
    if (sort === 'valueHigh') candidates.sort((a, b) => b.tradeValue - a.tradeValue);
    if (sort === 'valueLow') candidates.sort((a, b) => a.tradeValue - b.tradeValue);
    return candidates;
  }, [result.results, sort]);
  return {
    items,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(24),
  };
}

export function useTradeOfferMutations() {
  return {
    submitTradeOffer: useOnlineMutation(api.tradeOffers.submit),
    respondToTradeOffer: useOnlineMutation(api.tradeOffers.respond),
  };
}

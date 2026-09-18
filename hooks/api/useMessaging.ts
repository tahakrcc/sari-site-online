import { useEffect, useMemo } from 'react';
import { useQuery, useMutation, usePaginatedQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { ChatMessage, MessageThread } from '@/types/messaging';

export function useMyThreads() {
  return useMyThreadsState().items;
}

export function useMessageCenterSummary() {
  return useQuery(api.messageCenter.summary, {});
}

export function useMyThreadsState() {
  const participant1 = usePaginatedQuery(api.messaging.myThreadsAsParticipant1Paged, {}, { initialNumItems: 30 });
  const participant2 = usePaginatedQuery(api.messaging.myThreadsAsParticipant2Paged, {}, { initialNumItems: 30 });
  useEffect(() => {
    if (participant1.status === 'CanLoadMore' && participant1.results.length === 0) participant1.loadMore(30);
  }, [participant1.status, participant1.results.length, participant1.loadMore]);
  useEffect(() => {
    if (participant2.status === 'CanLoadMore' && participant2.results.length === 0) participant2.loadMore(30);
  }, [participant2.status, participant2.results.length, participant2.loadMore]);
  const items = useMemo(() => {
    const sorted = [...participant1.results, ...participant2.results]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const newestByParticipant = new Map<string, MessageThread>();
    for (const thread of sorted) {
      const key = thread.otherId ?? thread.id;
      if (!newestByParticipant.has(key)) newestByParticipant.set(key, thread as MessageThread);
    }
    return [...newestByParticipant.values()];
  }, [participant1.results, participant2.results]);
  return {
    items,
    isLoading: participant1.status === 'LoadingFirstPage' || participant2.status === 'LoadingFirstPage',
    isLoadingMore: participant1.status === 'LoadingMore' || participant2.status === 'LoadingMore',
    canLoadMore: participant1.status === 'CanLoadMore' || participant2.status === 'CanLoadMore',
    loadMore: () => {
      if (participant1.status === 'CanLoadMore') participant1.loadMore(30);
      if (participant2.status === 'CanLoadMore') participant2.loadMore(30);
    },
  };
}

export function useThread(otherPlayerId?: string) {
  return useQuery(api.messaging.getThread, otherPlayerId ? { otherPlayerId } : 'skip');
}

export function useThreadMessages(threadId?: string) {
  const result = usePaginatedQuery(
    api.messaging.threadMessagesPaged,
    threadId ? { threadId: threadId as any } : 'skip',
    { initialNumItems: 40 },
  );
  const items = useMemo(() => [...result.results]
    .map((message) => message as ChatMessage)
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt)), [result.results]);
  return {
    items,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(40),
  };
}

export function useMessagingMutations() {
  const ensureThread = useMutation(api.messaging.ensureThread);
  const sendPreset = useMutation(api.messaging.sendPreset);
  const markRead = useMutation(api.messaging.markRead);
  const deleteThread = useMutation(api.messaging.deleteThread);
  return { ensureThread, sendPreset, markRead, deleteThread };
}

export function useSupportThreads(isAdmin: boolean) {
  const adminThreads = usePaginatedQuery(api.support.allThreadsPaged, isAdmin ? {} : 'skip', { initialNumItems: 30 });
  const playerThreads = usePaginatedQuery(api.support.myThreadsPaged, !isAdmin ? {} : 'skip', { initialNumItems: 30 });
  const result = isAdmin ? adminThreads : playerThreads;
  return {
    items: result.results,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(30),
  };
}

export function useSupportThread(threadId?: string) {
  return useQuery(
    api.support.getThread,
    threadId && threadId !== 'new' ? { threadId: threadId as any } : 'skip',
  );
}

export function useSupportMessages(threadId?: string) {
  const result = usePaginatedQuery(
    api.support.messagesPaged,
    threadId && threadId !== 'new' ? { threadId: threadId as any } : 'skip',
    { initialNumItems: 40 },
  );
  const items = useMemo(() => [...result.results].sort((a, b) => a.sentAt - b.sentAt), [result.results]);
  return {
    items,
    isLoading: result.status === 'LoadingFirstPage',
    isLoadingMore: result.status === 'LoadingMore',
    canLoadMore: result.status === 'CanLoadMore',
    loadMore: () => result.loadMore(40),
  };
}

export function useSupportMutations() {
  const ensureThread = useMutation(api.support.ensureThread);
  const sendMessage = useMutation(api.support.sendMessage);
  const markRead = useMutation(api.support.markRead);
  const closeThread = useMutation(api.support.closeThread);
  const hideClosedThread = useMutation(api.support.hideClosedThread);
  return { ensureThread, sendMessage, markRead, closeThread, hideClosedThread };
}

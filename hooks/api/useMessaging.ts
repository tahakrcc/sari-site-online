import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyThreads() {
  return useQuery(api.messaging.myThreads) ?? [];
}

export function useMyThreadsState() {
  const threads = useQuery(api.messaging.myThreads);
  return { items: threads ?? [], isLoading: threads === undefined };
}

export function useThread(listingGameId?: string, buyerId?: string) {
  return useQuery(api.messaging.getThread, listingGameId ? { listingGameId, buyerId } : 'skip');
}

export function useMessagingMutations() {
  const ensureThread = useMutation(api.messaging.ensureThread);
  const sendPreset = useMutation(api.messaging.sendPreset);
  const markRead = useMutation(api.messaging.markRead);
  const deleteThread = useMutation(api.messaging.deleteThread);
  return { ensureThread, sendPreset, markRead, deleteThread };
}

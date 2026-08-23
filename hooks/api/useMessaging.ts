import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';

export function useMyThreads() {
  return useQuery(api.messaging.myThreads) ?? [];
}

export function useMyThreadsState() {
  const threads = useQuery(api.messaging.myThreads);
  return { items: threads ?? [], isLoading: threads === undefined };
}

export function useThread(otherPlayerId?: string) {
  return useQuery(api.messaging.getThread, otherPlayerId ? { otherPlayerId } : 'skip');
}

export function useMessagingMutations() {
  const ensureThread = useMutation(api.messaging.ensureThread);
  const sendPreset = useMutation(api.messaging.sendPreset);
  const markRead = useMutation(api.messaging.markRead);
  const deleteThread = useMutation(api.messaging.deleteThread);
  return { ensureThread, sendPreset, markRead, deleteThread };
}

export function useSupportThreads(isAdmin: boolean) {
  const adminThreads = useQuery(api.support.getAllThreads, isAdmin ? {} : 'skip');
  const playerThreads = useQuery(api.support.getMyThreads, !isAdmin ? {} : 'skip');

  const threads = isAdmin ? adminThreads : playerThreads;
  return { items: threads ?? [], isLoading: threads === undefined };
}

export function useSupportThread(threadId?: string) {
  return useQuery(
    api.support.getThread,
    threadId && threadId !== 'new' ? { threadId: threadId as any } : 'skip',
  );
}

export function useSupportMutations() {
  const ensureThread = useMutation(api.support.ensureThread);
  const sendMessage = useMutation(api.support.sendMessage);
  const markRead = useMutation(api.support.markRead);
  return { ensureThread, sendMessage, markRead };
}

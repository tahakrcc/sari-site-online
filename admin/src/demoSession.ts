import { useSyncExternalStore, type ReactNode } from 'react';

const duration = 30 * 60 * 1000;
const key = 'sari-araba-demo-until';
const listeners = new Set<() => void>();

export function demoExpiry() {
  return Number(sessionStorage.getItem(key)) || 0;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function useSession() {
  return useSyncExternalStore(subscribe, demoExpiry) > Date.now();
}

export function Authenticated({ children }: { children: ReactNode }) {
  return useSession() ? children : null;
}

export function Unauthenticated({ children }: { children: ReactNode }) {
  return useSession() ? null : children;
}

export function useAuthActions() {
  return {
    async signIn(username: string, password: string) {
      if (username !== 'demo' || password !== 'demo') throw new Error('Geçersiz deneme hesabı');
      sessionStorage.setItem(key, String(Date.now() + duration));
      listeners.forEach(listener => listener());
    },
    async signOut() {
      sessionStorage.removeItem(key);
      window.location.replace('/');
    },
  };
}

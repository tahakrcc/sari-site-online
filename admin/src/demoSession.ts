import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

type Session = { expiresAt: number; username: string; name: string; role: string; permissions: string[] };
let account: Session | undefined;
export function currentUser() { return account; }

let expiry: number | null = null;
const listeners = new Set<() => void>();
export function demoExpiry() { return expiry ?? 0; }

function update(value: number, user?: Session) {
  account = user;
  expiry = value;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function apiRequest<T>(path: string, data?: object): Promise<T> {
  const snapshot = expiry;
  const response = await fetch('/api/' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {});
  if (response.status === 401 && snapshot === expiry) update(0);
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Java servisi çalışmıyor.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'İstek tamamlanamadı.');
  return result;
}

function useSession() {
  return useSyncExternalStore(subscribe, () => expiry);
}

export function Authenticated({ children }: { children: ReactNode }) {
  const until = useSession();
  useEffect(() => {
    if (until === null) {
      let active = true;
      apiRequest<Session>('session')
        .then(data => { if (active) update(data.expiresAt, data); })
        .catch(() => { if (active) update(0); });
      return () => { active = false; };
    }
    if (until > 0) {
      const timer = window.setTimeout(() => update(0), Math.max(until - Date.now(), 0));
      return () => window.clearTimeout(timer);
    }
  }, [until]);
  return until && until > Date.now() ? children : null;
}

export function Unauthenticated({ children }: { children: ReactNode }) {
  return useSession() === 0 ? children : null;
}

export function useAuthActions() {
  return {
    async signIn(username: string, password: string) {
      const data = await apiRequest<Session>('login', { username, password });
      update(data.expiresAt, data);
    },
    async signOut() {
      try {
        await apiRequest('logout', {});
        update(0);
        window.location.replace('/');
      } catch {
        if (expiry) window.alert('Çıkış doğrulanamadı. Bağlantıyı kontrol edip tekrar deneyin.');
      }
    },
  };
}

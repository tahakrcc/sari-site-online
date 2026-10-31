import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Guard the integration: auth storage belongs to Convex, never to background timers.
test('background lifecycle cannot request sign-out or read a persisted logout deadline', () => {
  const lifecycle = readFileSync('providers/AppLifecycleProvider.tsx', 'utf8');
  const gate = readFileSync('components/auth/AuthGate.tsx', 'utf8');
  const authGate = gate.slice(gate.indexOf('export function AuthGate('), gate.indexOf('function ConnectionUnavailable('));
  expect(lifecycle).not.toMatch(/AsyncStorage|reauthenticate|signOut|Date\.now/);
  expect(authGate).not.toMatch(/useAppLifecycle|reauthenticate|signOut/);
  const provider = readFileSync('providers/ConvexClientProvider.tsx', 'utf8');
  expect(provider).toContain('SecureStore.getItemAsync');
  expect(provider).toContain('SecureStore.setItemAsync');
});

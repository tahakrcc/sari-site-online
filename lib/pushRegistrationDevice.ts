import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { registerPushForAccount, unregisterPushForAccount } from '@/lib/pushRegistration';

type Register = (args: { token: string; previousToken?: string }) => Promise<{ registered: boolean }>;
type Unregister = (args: { token: string }) => Promise<{ removed: boolean }>;
type ClearAll = () => Promise<unknown>;
export type PushRegistrationPhase = 'idle' | 'registering' | 'registered' | 'retrying' | 'unregistering' | 'removal-retrying' | 'permission-denied';
type PushRegistrationState = { accountId: string; phase: PushRegistrationPhase };

export const usePushRegistrationState = create<PushRegistrationState>(() => ({ accountId: '', phase: 'idle' }));

function setPhase(accountId: string, phase: PushRegistrationPhase) {
  usePushRegistrationState.setState({ accountId, phase });
}

export function markPushRegistrationPending(accountId: string, removing: boolean) {
  setPhase(accountId, removing ? 'removal-retrying' : 'retrying');
}

export class PushPermissionError extends Error {}

export function pushAvailable() {
  return Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';
}

function permissionAllowsPush(permission: Notifications.NotificationPermissionsStatus) {
  return permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

async function ensureAndroidChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Genel bildirimler',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

export async function pushPermissionAllowed() {
  if (!pushAvailable()) return false;
  return permissionAllowsPush(await Notifications.getPermissionsAsync());
}

export async function requestPushPermission() {
  if (!pushAvailable()) return false;
  await ensureAndroidChannel();
  const existing = await Notifications.getPermissionsAsync();
  if (permissionAllowsPush(existing)) return true;
  return permissionAllowsPush(await Notifications.requestPermissionsAsync());
}

const TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,180}\]$/;
const CACHE_PREFIX = 'push.tokens.v1.';
const CLEANUP_PREFIX = 'push.tokens.legacy-cleaned.v1.';
function cacheKey(accountId: string) {
  return `${CACHE_PREFIX}${[...accountId].map((character) => character.codePointAt(0)!.toString(16)).join('-')}`;
}

async function readTokens(accountId: string): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(cacheKey(accountId));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? [...new Set(parsed.filter((token): token is string => typeof token === 'string' && TOKEN_PATTERN.test(token)))] : [];
}

async function writeTokens(accountId: string, tokens: string[]) {
  if (tokens.length) await SecureStore.setItemAsync(cacheKey(accountId), JSON.stringify(tokens));
  else await SecureStore.deleteItemAsync(cacheKey(accountId));
}

async function wasUncachedTokenCleanupDone(accountId: string) {
  return await SecureStore.getItemAsync(`${CLEANUP_PREFIX}${cacheKey(accountId)}`) === '1';
}

async function markUncachedTokenCleanupDone(accountId: string) {
  await SecureStore.setItemAsync(`${CLEANUP_PREFIX}${cacheKey(accountId)}`, '1');
}

async function getCurrentToken() {
  await ensureAndroidChannel();
  const projectId =
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
    ?? (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
  if (!projectId) throw new Error('Bildirim projesi tanımlı değil.');
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

let operationQueue: Promise<void> = Promise.resolve();
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(operation, operation);
  operationQueue = result.then(() => undefined, () => undefined);
  return result;
}

let registrationJob: { accountId: string; promise: Promise<string> } | null = null;
let lastSuccessfulRegistration: { accountId: string; token: string; at: number } | null = null;

export function invalidatePushRegistration() {
  lastSuccessfulRegistration = null;
}

export function ensureDevicePushRegistration(accountId: string, register: Register, unregister: Unregister): Promise<string> {
  if (registrationJob?.accountId === accountId) return registrationJob.promise;
  const promise = serialize(async () => {
    const current = usePushRegistrationState.getState();
    if (current.accountId !== accountId || current.phase !== 'registered') setPhase(accountId, 'registering');
    try {
      if (!await pushPermissionAllowed()) throw new PushPermissionError('Bildirim izni kapalı.');
      const recent = lastSuccessfulRegistration;
      if (recent?.accountId === accountId && Date.now() - recent.at < 5 * 60_000) {
        setPhase(accountId, 'registered');
        return recent.token;
      }
      const token = await registerPushForAccount(accountId, { getToken: getCurrentToken, readTokens, writeTokens, register, unregister });
      lastSuccessfulRegistration = { accountId, token, at: Date.now() };
      setPhase(accountId, 'registered');
      return token;
    } catch (error) {
      setPhase(accountId, error instanceof PushPermissionError ? 'permission-denied' : 'retrying');
      throw error;
    }
  });
  registrationJob = { accountId, promise };
  void promise.finally(() => {
    if (registrationJob?.promise === promise) registrationJob = null;
  }).catch(() => undefined);
  return promise;
}

export function unregisterDevicePushRegistration(accountId: string, unregister: Unregister, clearUncachedTokens: ClearAll): Promise<void> {
  return serialize(async () => {
    setPhase(accountId, 'unregistering');
    try {
      await unregisterPushForAccount(accountId, {
        readTokens, writeTokens, unregister, clearUncachedTokens,
        wasUncachedTokenCleanupDone, markUncachedTokenCleanupDone,
      });
      if (lastSuccessfulRegistration?.accountId === accountId) lastSuccessfulRegistration = null;
      setPhase(accountId, 'idle');
    } catch (error) {
      setPhase(accountId, 'removal-retrying');
      throw error;
    }
  });
}

import { Platform } from 'react-native';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { ensureLocalModel, retainLocalModel } from './vehicleModelCache';

/** Storage URLs identify immutable files; removing the presentation hint shares quiz/studio downloads. */
export async function acquireModelFile(url: string): Promise<{ uri: string; release: () => void }> {
  if (Platform.OS === 'web' || !/^https?:\/\//.test(url)) return { uri: url, release: () => {} };
  const identity = new URL(url);
  identity.searchParams.delete('ext');
  const key = await digestStringAsync(CryptoDigestAlgorithm.SHA256, identity.toString());
  const release = retainLocalModel(key, 0);
  try {
    return { uri: await ensureLocalModel(key, url, 0), release };
  } catch (error) { release(); throw error; }
}

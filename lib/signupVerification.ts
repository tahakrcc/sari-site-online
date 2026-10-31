import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';

import { canSkipSignupProof } from '@/shared/signupEnvironment';

const SIGNUP_VERIFICATION_URL = process.env.EXPO_PUBLIC_SIGNUP_VERIFICATION_URL
  ?? 'https://sariaraba.com.tr/kayit-dogrula.html';
const CALLBACK_URL = 'sariaraba://auth-verified';
export type AuthVerificationScope = 'signup' | 'signin' | 'recovery' | 'recovery-regenerate';

export async function obtainAuthVerification(scope: AuthVerificationScope) {
  // Yerel doğrulama atlaması hem istemcide açıkça istenmiş hem de gerçek
  // loopback sunucuya bağlı olmalı. Nihai yetki kontrolü yine sunucudadır.
  if (canSkipSignupProof(
    process.env.EXPO_PUBLIC_LOCAL_SIGNUP_WITHOUT_PROOF,
    process.env.EXPO_PUBLIC_CONVEX_URL,
  )) {
    return { authNonce: 'local-development', authProof: 'local-development' };
  }

  const authNonce = Crypto.randomUUID();
  const verificationUrl = `${SIGNUP_VERIFICATION_URL}?nonce=${encodeURIComponent(authNonce)}&scope=${encodeURIComponent(scope)}`;
  const result = await WebBrowser.openAuthSessionAsync(verificationUrl, CALLBACK_URL);
  if (result.type !== 'success') throw new Error('Kayıt doğrulaması tamamlanmadı.');

  const callback = new URL(result.url);
  const returnedNonce = callback.searchParams.get('nonce');
  const returnedScope = callback.searchParams.get('scope');
  const authProof = callback.searchParams.get('proof');
  if (callback.protocol !== 'sariaraba:' || callback.hostname !== 'auth-verified'
    || returnedNonce !== authNonce || returnedScope !== scope || !authProof) {
    throw new Error('Güvenlik doğrulaması geçersiz. Lütfen yeniden deneyin.');
  }
  return { authNonce, authProof };
}

export async function obtainSignupVerification() {
  return await obtainAuthVerification('signup');
}

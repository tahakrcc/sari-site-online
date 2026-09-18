import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';

import { isLocalConvexUrl } from '@/shared/signupEnvironment';

const SIGNUP_VERIFICATION_URL = process.env.EXPO_PUBLIC_SIGNUP_VERIFICATION_URL
  ?? 'https://sariaraba.com.tr/kayit-dogrula.html';
const CALLBACK_URL = 'sariaraba://signup-verified';

export async function obtainSignupVerification() {
  // Yerel Convex'te Cloudflare tarayıcısı açılmaz. Asıl yetki kontrolü sunucuda
  // deployment bayrağı + loopback adresiyle birlikte yapılır.
  if (isLocalConvexUrl(process.env.EXPO_PUBLIC_CONVEX_URL)) {
    return { signupNonce: 'local-development', signupProof: 'local-development' };
  }

  const signupNonce = Crypto.randomUUID();
  const verificationUrl = `${SIGNUP_VERIFICATION_URL}?nonce=${encodeURIComponent(signupNonce)}`;
  const result = await WebBrowser.openAuthSessionAsync(verificationUrl, CALLBACK_URL);
  if (result.type !== 'success') throw new Error('Kayıt doğrulaması tamamlanmadı.');

  const callback = new URL(result.url);
  const returnedNonce = callback.searchParams.get('nonce');
  const signupProof = callback.searchParams.get('proof');
  if (callback.protocol !== 'sariaraba:' || callback.hostname !== 'signup-verified'
    || returnedNonce !== signupNonce || !signupProof) {
    throw new Error('Kayıt doğrulaması geçersiz. Lütfen yeniden deneyin.');
  }
  return { signupNonce, signupProof };
}

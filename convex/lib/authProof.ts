import { env } from '../_generated/server';

const AUTH_PROOF_MAX_AGE_MS = 10 * 60 * 1000;

export const INVALID_SIGNUP_PROOF = 'Kayıt güvenlik doğrulaması geçersiz veya süresi dolmuş.';
export const INVALID_AUTH_PROOF = 'Güvenlik doğrulaması geçersiz veya süresi dolmuş.';
export const AUTH_CHALLENGE_REQUIRED = 'AUTH_CHALLENGE_REQUIRED|Çok fazla deneme yapıldı. İnsan doğrulaması gerekli.';

export type AuthProofScope = 'signup' | 'signin' | 'admin-signin' | 'recovery' | 'recovery-regenerate';

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/gu, '+').replace(/_/gu, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export async function verifiedAuthProof(
  params: Partial<Record<string, unknown>>,
  expectedScope: AuthProofScope,
) {
  const proof = typeof params.authProof === 'string'
    ? params.authProof
    : typeof params.signupProof === 'string' ? params.signupProof : '';
  const nonce = typeof params.authNonce === 'string'
    ? params.authNonce
    : typeof params.signupNonce === 'string' ? params.signupNonce : '';
  const secret = env.SIGNUP_PROOF_SECRET;
  const invalidMessage = expectedScope === 'signup' ? INVALID_SIGNUP_PROOF : INVALID_AUTH_PROOF;
  if (!secret || secret.length < 32 || !/^[a-f0-9-]{36}$/iu.test(nonce)) throw new Error(invalidMessage);
  const parts = proof.split('.');
  if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9_-]+$/u.test(part))) throw new Error(invalidMessage);

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const validSignature = await crypto.subtle.verify(
      'HMAC',
      key,
      decodeBase64Url(parts[1]),
      new TextEncoder().encode(parts[0]),
    );
    if (!validSignature) throw new Error(invalidMessage);
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as Record<string, unknown>;
    const now = Date.now();
    const legacySignupProof = payload.v === 1 && expectedScope === 'signup' && payload.scope === undefined;
    const scopedProof = payload.v === 2 && payload.scope === expectedScope;
    if ((!legacySignupProof && !scopedProof) || typeof payload.jti !== 'string' || !/^[a-f0-9-]{36}$/iu.test(payload.jti)
      || payload.nonce !== nonce || typeof payload.exp !== 'number' || payload.exp <= now
      || payload.exp > now + AUTH_PROOF_MAX_AGE_MS) throw new Error(invalidMessage);
    return { proofId: payload.jti, expiresAt: payload.exp };
  } catch {
    throw new Error(invalidMessage);
  }
}

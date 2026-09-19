const TEST_SECRET = 'test-only-signup-proof-secret-32-bytes-minimum';

function base64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

export async function testSignupProof(scope: 'signup' | 'signin' | 'admin-signin' | 'recovery' | 'recovery-regenerate' = 'signup') {
  const authNonce = crypto.randomUUID();
  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    v: 2,
    jti: crypto.randomUUID(),
    nonce: authNonce,
    scope,
    exp: Date.now() + 5 * 60 * 1000,
  })));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(TEST_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = base64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))));
  return { authNonce, authProof: `${payload}.${signature}` };
}

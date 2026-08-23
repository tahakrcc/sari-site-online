const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function base64UrlToBytes(value: string) {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function encodeBase32(bytes: Uint8Array) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function decodeBase32(input: string) {
  const normalized = input.toUpperCase().replace(/[^A-Z2-7]/gu, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) throw new Error('Geçersiz TOTP sırrı.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(output);
}

function movingFactorBytes(counter: number) {
  const bytes = new Uint8Array(8);
  let remaining = Math.floor(counter);
  for (let index = 7; index >= 0; index -= 1) {
    bytes[index] = remaining & 255;
    remaining = Math.floor(remaining / 256);
  }
  return bytes;
}

export async function generateTotp(secret: string, timestampMs: number, digits = 6, periodSeconds = 30) {
  const key = await crypto.subtle.importKey(
    'raw',
    decodeBase32(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const counter = Math.floor(timestampMs / 1000 / periodSeconds);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, movingFactorBytes(counter)));
  const offset = signature[signature.length - 1] & 15;
  const binary = ((signature[offset] & 127) << 24)
    | ((signature[offset + 1] & 255) << 16)
    | ((signature[offset + 2] & 255) << 8)
    | (signature[offset + 3] & 255);
  return (binary % 10 ** digits).toString().padStart(digits, '0');
}

export async function verifyTotp(secret: string, code: string, timestampMs: number, window = 1) {
  const normalized = code.replace(/\s/gu, '');
  if (!/^\d{6}$/u.test(normalized)) return false;
  for (let offset = -window; offset <= window; offset += 1) {
    if (await generateTotp(secret, timestampMs + offset * 30_000) === normalized) return true;
  }
  return false;
}

async function encryptionKey(keyMaterial: string, usage: KeyUsage[]) {
  if (keyMaterial.length < 32) throw new Error('ADMIN_MFA_ENCRYPTION_KEY en az 32 karakter olmalıdır.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(keyMaterial));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, usage);
}

export async function encryptMfaSecret(secret: string, keyMaterial: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(keyMaterial, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(secret),
  ));
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(ciphertext)}`;
}

export async function decryptMfaSecret(payload: string, keyMaterial: string) {
  const [version, ivValue, ciphertextValue] = payload.split('.');
  if (version !== 'v1' || !ivValue || !ciphertextValue) throw new Error('MFA sırrı okunamadı.');
  const key = await encryptionKey(keyMaterial, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64UrlToBytes(ivValue) },
    key,
    base64UrlToBytes(ciphertextValue),
  );
  return new TextDecoder().decode(plaintext);
}

export function generateMfaSecret() {
  return encodeBase32(crypto.getRandomValues(new Uint8Array(20)));
}

export function normalizeRecoveryCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/gu, '');
}

export function generateRecoveryCodes(count = 10) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: count }, () => {
    const random = crypto.getRandomValues(new Uint8Array(8));
    const raw = Array.from(random, (byte) => alphabet[byte % alphabet.length]).join('');
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}

export async function hashRecoveryCode(code: string, keyMaterial: string) {
  if (keyMaterial.length < 32) throw new Error('ADMIN_MFA_ENCRYPTION_KEY en az 32 karakter olmalıdır.');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(keyMaterial),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(normalizeRecoveryCode(code))));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

import { describe, expect, it } from 'vitest';

import { canSkipSignupProof, isLocalConvexUrl } from './signupEnvironment';

describe('kayıt ortamı güvenliği', () => {
  it('yalnızca http loopback adreslerini yerel kabul eder', () => {
    expect(isLocalConvexUrl('http://127.0.0.1:3210')).toBe(true);
    expect(isLocalConvexUrl('http://localhost:3210')).toBe(true);
    expect(isLocalConvexUrl('http://[::1]:3210')).toBe(true);
    expect(isLocalConvexUrl('https://shocking-rabbit-956.convex.cloud')).toBe(false);
    expect(isLocalConvexUrl('https://127.0.0.1.example.com')).toBe(false);
    expect(isLocalConvexUrl('not-a-url')).toBe(false);
  });

  it('bayrak ve yerel adres birlikte değilse doğrulamayı atlamaz', () => {
    expect(canSkipSignupProof('1', 'http://127.0.0.1:3210')).toBe(true);
    expect(canSkipSignupProof(undefined, 'http://127.0.0.1:3210')).toBe(false);
    expect(canSkipSignupProof('0', 'http://localhost:3210')).toBe(false);
    expect(canSkipSignupProof('1', 'https://shocking-rabbit-956.convex.cloud')).toBe(false);
  });
});

import { exportJWK, exportPKCS8, generateKeyPair } from 'jose';

// Convex Auth oturum jetonu üretmek için imza anahtarı ister. Testlerde gerçek
// giriş/kayıt akışını (hız sınırı ve hesap kurtarma dahil) çalıştırabilmek için
// süreç başına tek kullanımlık bir anahtar çifti üretilir. Bu anahtar yalnızca
// bellekte yaşar ve hiçbir ortama yazılmaz.
const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });

process.env.JWT_PRIVATE_KEY = await exportPKCS8(privateKey);
process.env.JWKS = JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), use: 'sig' }] });
process.env.SITE_URL = process.env.SITE_URL ?? 'http://localhost:8081';
process.env.CONVEX_SITE_URL = process.env.CONVEX_SITE_URL ?? 'http://localhost:8081';

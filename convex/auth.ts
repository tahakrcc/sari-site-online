import { Password } from '@convex-dev/auth/providers/Password';
import { convexAuth } from '@convex-dev/auth/server';

// E-posta + şifre ile kimlik doğrulama. Oyuncu profili ilk girişten sonra
// players.ensureProfile mutation'ı ile oluşturulur.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [Password],
});

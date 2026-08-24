import { ConvexReactClient } from 'convex/react';

const url = import.meta.env.VITE_CONVEX_URL as string | undefined;
if (!url) {
  throw new Error('VITE_CONVEX_URL tanımlı değil. admin/.env.local içine ekle (uygulamadaki EXPO_PUBLIC_CONVEX_URL ile aynı).');
}

export const convex = new ConvexReactClient(url);

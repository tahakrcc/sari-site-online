import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Ayrı admin web uygulaması. Mevcut Convex backend'ine (convex/_generated) bağlanır.
// base '/admin/' → domain/admin altında sunmak için (subdomain kullanacaksan '/' yap).
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: { port: 5199 },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Ayrı admin web uygulaması. Mevcut Convex backend'ine (convex/_generated) bağlanır.
export default defineConfig({
  base: '/yonetim-bc6bd7e354f884c29b8514f9e8383fc6fd93/',
  plugins: [react()],
  build: { manifest: true },
  server: { port: 5199 },
});

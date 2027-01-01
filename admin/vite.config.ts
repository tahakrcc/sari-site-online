import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const proxy = { '/api': 'http://127.0.0.1:8097' };

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { 'convex/react': fileURLToPath(new URL('./tests/brokerage.mock.ts', import.meta.url)) },
  },
  build: { manifest: true },
  server: { proxy, host: '127.0.0.1', port: 5199, strictPort: true },
  preview: { proxy, host: '127.0.0.1', port: 4199, strictPort: true },
});

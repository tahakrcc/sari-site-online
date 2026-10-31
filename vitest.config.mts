import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // tsconfig'deki "@/*" → proje kökü alias'ını testlerde de çöz (bkz. tsconfig paths).
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'edge-runtime',
    include: [
      'admin/src/lib/**/*.test.ts',
      'convex/**/*.test.ts',
      'hooks/**/*.test.ts',
      'lib/**/*.test.ts',
      'shared/**/*.test.ts',
      'store/**/*.test.ts',
      'components/**/*.test.ts',
    ],
    // Convex Auth'un jeton imzalama anahtarını test süreci için üretir.
    setupFiles: ['./convex/vitest.setup.ts'],
  },
});

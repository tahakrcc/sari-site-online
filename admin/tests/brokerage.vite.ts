import { defineConfig, mergeConfig } from 'vite';
import config from '../vite.config';
export default mergeConfig(config, defineConfig({
  cacheDir: 'node_modules/.vite-brokerage-test',
  optimizeDeps: { entries: ['tests/brokerage.html'] },
  server: { port: 5204 },
}));

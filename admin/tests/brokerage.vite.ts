import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Isolated UI fixture: no authentication or live Convex connection is loaded.
export default defineConfig({
  root: fileURLToPath(new URL("../", import.meta.url)),
  plugins: [react()],
  cacheDir: "node_modules/.vite-brokerage-test",
  optimizeDeps: { entries: ["tests/brokerage.html"] },
  resolve: {
    alias: {
      "convex/react": fileURLToPath(
        new URL("./brokerage.mock.ts", import.meta.url),
      ),
    },
  },
  server: { host: "127.0.0.1", port: 5204, strictPort: true },
});

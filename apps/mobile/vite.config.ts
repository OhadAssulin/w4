// Builds the desktop UI (apps/desktop/src/renderer) for the iPhone shell.
// The only difference is the bridge: src/bridge implements window.w4 with
// Capacitor and a small native plugin instead of Electron's main process.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const renderer = resolve(import.meta.dirname, "../desktop/src/renderer/src");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": renderer } },
  optimizeDeps: { exclude: ["@matrix-org/matrix-sdk-crypto-wasm"] },
  worker: { format: "es" },
  build: { target: "safari16", outDir: "dist", emptyOutDir: true },
  server: { port: 5180, host: true },
});

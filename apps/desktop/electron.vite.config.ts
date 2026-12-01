import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const root = import.meta.dirname;

export default defineConfig({
  main: {
    build: {
      // Workspace packages ship TypeScript sources: bundle them instead of requiring at runtime.
      externalizeDeps: { exclude: ["@w4/events"] },
      rollupOptions: { input: { index: resolve(root, "src/main/index.ts") } },
    },
  },
  preload: {
    build: {
      // Sandboxed preloads must be a single CommonJS file.
      externalizeDeps: false,
      rollupOptions: {
        input: { index: resolve(root, "src/preload/index.ts") },
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    root: resolve(root, "src/renderer"),
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": resolve(root, "src/renderer/src") } },
    optimizeDeps: { exclude: ["@matrix-org/matrix-sdk-crypto-wasm"] },
    build: {
      target: "chrome140",
      rollupOptions: { input: { index: resolve(root, "src/renderer/index.html") } },
    },
    worker: { format: "es" },
  },
});

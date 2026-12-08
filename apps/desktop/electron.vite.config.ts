import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const root = import.meta.dirname;

export default defineConfig({
  main: {
    build: {
      // Workspace packages ship TypeScript sources: bundle them instead of requiring at runtime.
      externalizeDeps: { exclude: ["@w4/ai", "@w4/events", "@w4/vault"] },
      rollupOptions: { input: { index: resolve(root, "src/main/index.ts") } },
    },
  },
  preload: {
    build: {
      // Sandboxed preloads must be a single CommonJS file each (no shared chunks).
      externalizeDeps: false,
      isolatedEntries: true,
      rollupOptions: {
        // index: the UI's bridge. autofill: every website frame. popup: the fill dropdown.
        input: {
          index: resolve(root, "src/preload/index.ts"),
          autofill: resolve(root, "src/preload/autofill.ts"),
          popup: resolve(root, "src/preload/popup.ts"),
        },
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
      // Every launch parses the whole UI bundle: minified, that's a fraction of the work. Source maps keep
      // DevTools on the original code (only read when DevTools is open). `pnpm dev` isn't minified.
      minify: true,
      sourcemap: true,
      rollupOptions: { input: { index: resolve(root, "src/renderer/index.html"), autofill: resolve(root, "src/renderer/autofill.html") } },
    },
    worker: { format: "es" },
  },
});

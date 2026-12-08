// Builds the desktop UI (apps/desktop/src/renderer) for the iPhone shell.
// The only difference is the bridge: src/bridge implements window.w4 with
// Capacitor and a small native plugin instead of Electron's main process.
import { resolve } from "node:path";
import { build, defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const renderer = resolve(import.meta.dirname, "../desktop/src/renderer/src");

/**
 * dist/autofill.js: W4 Passwords' page script (src/autofill-page.ts) as one plain
 * script, which the WebTabs plugin injects into every website frame.
 */
function autofillScript(): Plugin {
  return {
    name: "w4-autofill-script",
    apply: "build",
    async generateBundle() {
      const out = await build({
        configFile: false,
        logLevel: "warn",
        build: {
          write: false,
          target: "safari16",
          minify: true,
          lib: { entry: resolve(import.meta.dirname, "src/autofill-page.ts"), formats: ["iife"], name: "w4autofillPage", fileName: () => "autofill.js" },
        },
      });
      const result = Array.isArray(out) ? out[0] : out;
      const chunk = result && "output" in result ? result.output.find((o) => o.type === "chunk") : undefined;
      if (!chunk || chunk.type !== "chunk") throw new Error("autofill.js didn't build");
      this.emitFile({ type: "asset", fileName: "autofill.js", source: chunk.code });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), autofillScript()],
  resolve: { alias: { "@": renderer } },
  optimizeDeps: { exclude: ["@matrix-org/matrix-sdk-crypto-wasm"] },
  worker: { format: "es" },
  build: { target: "safari16", outDir: "dist", emptyOutDir: true },
  server: { port: 5180, host: true },
});

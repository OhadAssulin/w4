import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "ai.w4.app",
  appName: "Web4",
  webDir: "dist",
  ios: {
    // The UI handles safe areas itself (env(safe-area-inset-*)).
    contentInset: "never",
    // WebRTC calls and the rust crypto need a modern WebKit.
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    Keyboard: { resize: "native" },
  },
};

export default config;

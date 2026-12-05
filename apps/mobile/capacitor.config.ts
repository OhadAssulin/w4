import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "ai.w4.app",
  appName: "W4",
  webDir: "dist",
  ios: {
    // The UI handles safe areas itself (env(safe-area-inset-*)).
    contentInset: "never",
    // WebRTC calls and the rust crypto need a modern WebKit.
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    // The UI is served from https://localhost; a W4 server on your network (or this
    // computer, from the emulator) is plain http.
    allowMixedContent: true,
    // The UI's CSS (Tailwind 4) and the rust crypto need Chrome 111 or newer; the
    // system WebView updates from Google Play.
    minWebViewVersion: 111,
  },
  plugins: {
    Keyboard: { resize: "native" },
    // W4 is light: dark status and navigation bar icons, even in dark mode. The UI
    // pads itself for the bars (env(safe-area-inset-*)) like on iPhone.
    SystemBars: { style: "LIGHT", insetsHandling: "css" },
  },
};

export default config;

# Web4 for iPhone

The desktop UI (`apps/desktop/src/renderer`) in a native iOS shell (Capacitor 8).
Same Matrix end-to-end encryption, agents, MCP Apps, calls, ⌘T box and websites;
below 700 px wide the UI switches to one screen at a time with back buttons.

What's different from desktop is only the bridge (`window.w4`, see `src/bridge`):

| Desktop (Electron main) | iPhone |
|---|---|
| session file encrypted with safeStorage | iOS Keychain (dropped after a reinstall, when the crypto store is gone) |
| API calls through the main process | `fetch` from the web view (the API allows `capacitor://localhost`) |
| MCP Apps on a `w4app://` origin + CSP header | sandboxed iframe from a `blob:` URL, CSP as the first `<meta>` |
| Old Web tabs: `WebContentsView` | `WebTabs` plugin (`native/WebTabsPlugin.swift`): real `WKWebView`s drawn where the UI asks |
| server picker in `userData/server.json` | Capacitor Preferences; default `http://localhost:8080` (the simulator shares the Mac's network) |

## Build and run

Requirements: Xcode 26, CocoaPods, an iOS simulator (`xcodebuild -downloadPlatform iOS`).

```sh
cd apps/mobile
npx vite build && npx cap sync ios       # web bundle + plugins into the iOS project
open ios/App/App.xcworkspace             # Run on a simulator or your iPhone (sign with your Apple ID)
```

On a real iPhone, pick your Mac's address under **Server** on the welcome screen
(e.g. `192.168.1.20`), on the same Wi-Fi.

If you regenerate the iOS project (`rm -rf ios && npx cap add ios --packagemanager CocoaPods`),
run `python3 scripts/customize-ios.py` to re-apply Web4's changes (plugins, view
controller, permissions, `w4://` links, icon). CocoaPods is used instead of Swift
Package Manager because SPM's binary downloads stall on some networks.

## Test

```sh
open -a Simulator                              # boot an iPhone
node apps/mobile/scripts/ios-harness.mjs       # builds, installs fresh, runs the tour
```

The tour signs up, asks Scout for a shortlist (live activity, the app full screen),
uses the open box, opens a website and the call settings, with screenshots in
`apps/mobile/.harness/ios/`. The harness reuses the desktop step runner.

Not yet: push notifications when the app is closed (APNs + a push gateway), screen
sharing (WebKit on iOS can't capture the screen). Emoji avatars show as "?" in some
simulator runtimes, which lack the emoji font; real devices are fine.

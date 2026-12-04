# W4 for iPhone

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
| system notifications, badge, click and Reply | `Notify` plugin (`native/NotifyPlugin.swift`): iOS notifications while W4 runs, a banner for another conversation even in the foreground, Reply, the icon badge |

Everything else is the shared UI, so features land on both at once; below 700 px
the layout adapts: apps in the side panel open full screen (with their tabs), a
thread takes the screen with a back arrow, and "W4 as <agent>" is one screen at a time.

## Moving between your Mac and your iPhone

Sign in on the iPhone with the same account (confirm it's you with your recovery
key, or approve it from the Mac). Then:

- your conversations, sidebar, profiles, names and pictures you gave people, and
  agents you added are the same on both (as before)
- where you put each app (inline or side panel), your saved apps and your pinned
  websites follow you (account data `w4.apps`, `w4.sites`; website logins stay
  per device)
- handoff: the conversation you're in and what you'd typed reach your other
  verified devices, end-to-end encrypted (`w4.handoff`, to-device); the other one
  offers "Continue from your Mac / iPhone" with your draft in place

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
run `python3 scripts/customize-ios.py` to re-apply W4's changes (plugins, view
controller, permissions, `w4://` links, icon). CocoaPods is used instead of Swift
Package Manager because SPM's binary downloads stall on some networks.

## Test

```sh
open -a Simulator                              # boot an iPhone
node apps/mobile/scripts/ios-harness.mjs       # builds, installs fresh, runs the tour
```

The tour signs up, asks Noa for a shortlist (live activity, the app full screen),
uses the open box, opens a website and the call settings, with screenshots in
`apps/mobile/.harness/ios/`. The harness reuses the desktop step runner.

Two more tours: `node apps/mobile/scripts/parity-tour.mjs` (the desktop's newer
features on the phone: the Agent Store and your name/picture for an agent, inline
apps and side-panel tabs, Convert to inline UI, threads, "W4 as <agent>",
profiles, a pinned website in full screen) and `node apps/mobile/scripts/continuity-test.mjs`
(one person on the Mac and the iPhone: sync and handoff both ways).

Not yet: push notifications when the app is closed (APNs + a push gateway), screen
sharing (WebKit on iOS can't capture the screen). Emoji avatars show as "?" in some
simulator runtimes, which lack the emoji font; real devices are fine.

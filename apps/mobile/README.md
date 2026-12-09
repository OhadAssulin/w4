# W4 for iPhone and Android

The desktop UI (`apps/desktop/src/renderer`) in a native shell (Capacitor 8), for
iPhone and for Android. Same Matrix end-to-end encryption, agents, MCP Apps, calls,
⌘T box and websites; below 700 px wide the UI switches to one screen at a time
with back buttons (an Android tablet, wider than that, gets the desktop layout).

What's different from desktop is only the bridge (`window.w4`, see `src/bridge`,
shared by both phones) and two native plugins per phone:

| Desktop (Electron main) | iPhone | Android |
|---|---|---|
| session file encrypted with safeStorage | iOS Keychain (dropped after a reinstall, when the crypto store is gone) | encrypted with an Android Keystore key; no backups (`allowBackup="false"`: keys stay on the phone) |
| API calls through the main process | `fetch` from the web view (the API allows `capacitor://localhost`) | the same (the API allows `https://localhost`) |
| MCP Apps on a `w4app://` origin + CSP header | sandboxed iframe from a `blob:` URL, CSP as the first `<meta>` | the same |
| Old Web tabs: `WebContentsView` | `WebTabs` plugin (`native/WebTabsPlugin.swift`): real `WKWebView`s drawn where the UI asks | `WebTabs` plugin (`native/android/java/…/WebTabsPlugin.java`): real `WebView`s drawn where the UI asks |
| website logins per profile (sessions) | a website data store per profile (iOS 17+) | a WebView profile per profile (system WebView 128+) |
| server picker in `userData/server.json` | Capacitor Preferences; default `http://localhost:8080` (the simulator shares the Mac's network) | the same; the emulator reaches the Mac through `adb reverse` |
| system notifications, badge, click and Reply | `Notify` plugin (`native/NotifyPlugin.swift`): iOS notifications while W4 runs, a banner for another conversation even in the foreground, Reply, the icon badge | `Notify` plugin (`NotifyPlugin.java`): a conversation-style notification per conversation while W4 runs, Reply (sent when W4 next runs if Android had stopped it), the launcher badge |
| W4 Passwords: the vault in the main process, its key wrapped by safeStorage; the autofill preload in every website frame (isolated world) | the vault in the web view (`src/bridge/passwords`, the desktop's `VaultStore` and format), its key in the Keychain; the same page script (`@w4/vault/dom`, built as `dist/autofill.js`) in every frame, in W4's own `WKContentWorld` (`native/WebAutofill.swift`); Face ID before a password is shown, copied, exported or filled | the same, the key in the Android Keystore; the script at document start with `addWebMessageListener` (`WebAutofill.java`; no isolated world, so the page's messages are only hints and each frame's origin comes from Android); the fingerprint |
| downloads (attachments, the recovery key, the passwords export): the download flow | the share sheet (Save to Files, AirDrop, another app; `src/bridge/files.ts`) | the same (Save to Downloads, another app) |
| — | — | the system back gesture: closes what's on top (dialogs, menus, the long-press sheet, the open box), then a thread, the permissions, a call (its chat, under the call bar), a full-screen app (the app and the chat), a website's history, the conversation; at the list W4 goes to the background (`core/system-back.ts`) |

Everything else is the shared UI, so features land on all three at once; below 700 px
the layout adapts: press and hold a conversation, a folder, a website or a profile for
the menu the Mac shows on ⋯ or a right-click (phones have no hover, and iOS sends no
right-click); keep holding and move to drag a conversation or folder (into a folder,
into Pinned, or to reorder), as the Mac does with the mouse; a thread takes the screen with a back arrow, and
"W4 as <agent>" is one screen at a time. More of the phone's own ways:

- split view is top and bottom: an app in the side panel (with its tabs) opens over the chat, half and half. Drag the
  bar between them to give one more room (let go near the top or bottom and the other takes the screen), or tap App
  or Chat on it for that one full screen. A full-screen app keeps the latest message in a strip under it, a full-screen
  chat the app's name in a strip over it (× closes the app): tap the strip for both again (`PhoneSplit.tsx`)
- the tab switcher, as Arc's on iPhone: the square with a number (on the list, and in a conversation's, a website's or
  an app tab's title bar) shows everything open in the profile as cards, the one you used last on this phone first.
  Swipe through them, tap one to go there (`components/switcher`)
- the header's back arrow goes one step back, as Android's gesture does: a full-screen app goes back to the app and
  the chat, a call to the chat, then the list
- a call takes the screen; "Show the chat" (or back) shows the conversation under a call bar, which goes back to the call
- Permissions & details (the Mac's shield in the title bar) is in the members list: tap the conversation's name
- press and hold a conversation's or a website's title bar for its menu (Rename…, the address bar), as the Mac's right-click
- websites: the fill bar above the page offers your logins for its sign-in form (or a strong password on a sign-up form);
  "Save password?" after you sign in, as on the Mac; Settings → Appearance can hide websites' address bar
- what's only on hover on the Mac shows on a touch screen (favorites' names under their tiles, the layout editor toggle,
  the pencil for your name for someone), saved apps are in Search (the Mac has them in ⌘K), and menus leave out keyboard shortcuts

## Moving between your Mac, iPhone and Android phone

Sign in on a phone with the same account (confirm it's you with your recovery
key, or approve it from another device). Then:

- your conversations, sidebar (pins, folders, archive), profiles, names and pictures
  you gave people, and agents you added are the same everywhere (which folders you
  closed stays per device)
- where you put each app (inline or side panel), your saved apps, your pinned
  websites (and their place in Pinned) and the background you chose for each
  conversation follow you (account data `w4.apps`, `w4.sites`, `w4.sidebar`,
  `w4.backgrounds`; website logins stay per device)
- handoff: the conversation you're in and what you'd typed reach your other
  verified devices, end-to-end encrypted (`w4.handoff`, to-device); the others
  offer "Continue from your Mac / iPhone / Android phone" with your draft in place

## Build and run: iPhone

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

## Build and run: Android

Requirements: JDK 21 (`brew install openjdk@21`), the Android SDK with platform 36,
build tools, the emulator and a system image, and an emulator:

```sh
brew install --cask android-commandlinetools
sdkmanager --sdk_root=$HOME/Library/Android/sdk "cmdline-tools;latest" "platform-tools" "emulator" \
  "platforms;android-36" "build-tools;36.0.0" "system-images;android-36;google_apis;arm64-v8a"
~/Library/Android/sdk/cmdline-tools/latest/bin/avdmanager create avd -n W4_Pixel \
  -k "system-images;android-36;google_apis;arm64-v8a" -d pixel_8
```

```sh
cd apps/mobile
npx vite build && npx cap sync android   # web bundle + plugins into the Android project
adb reverse tcp:8080 tcp:8080            # the emulator's localhost:8080 is the Mac's W4 server
cd android && ./gradlew installDebug     # or open the android folder in Android Studio
```

On a real phone over USB, `adb reverse` works the same; over Wi-Fi, pick your Mac's
address under **Server** on the welcome screen.

W4's Java lives in `native/android/java` (a source folder of the app module) and its
resources in `native/android/res`. If you regenerate the Android project
(`rm -rf android && npx cap add android`), run `python3 scripts/customize-android.py`
to re-apply W4's changes (the plugins' source folder, resources and icons, permissions,
`w4://` links, the Reply receiver, local http, the launch screen).

Behind a proxy that inspects TLS, Gradle needs the proxy's root certificate in a Java
truststore (`systemProp.javax.net.ssl.trustStore` in `~/.gradle/gradle.properties`),
and, if it blocks Maven Central, a mirror in `~/.gradle/init.d`.

## Test

```sh
open -a Simulator                                  # boot an iPhone
node apps/mobile/scripts/ios-harness.mjs           # builds, installs fresh, runs the tour
node apps/mobile/scripts/android-harness.mjs       # the same on Android (boots the emulator if needed)
```

The tour signs up, asks Noa for a shortlist (live activity, the app over the chat and full screen),
uses the open box, opens a website and the call settings, with screenshots in
`apps/mobile/.harness/ios/` and `.harness/android/`. The harnesses reuse the desktop step runner.

More tours (each takes `iphone` or `android`, default iPhone):

- `node apps/mobile/scripts/parity-tour.mjs [android]`: the desktop's newer features on
  the phone (the Agent Store and your name/picture for an agent, inline apps and
  side-panel tabs, Convert to inline UI, threads, "W4 as <agent>", profiles, a pinned
  website in full screen)
- `node apps/mobile/scripts/profile-logins-test.mjs [android]`: website logins per profile
- `node apps/mobile/scripts/continuity-test.mjs [android]`: one person on the Mac and a
  phone, sync and handoff both ways
- `node apps/mobile/scripts/three-devices-test.mjs`: one person on the Mac, the iPhone and
  Android: what you set up follows you to each, and handoff goes Android → Mac → iPhone → Android
- `node apps/mobile/scripts/android-system-test.mjs`: Android's back gesture, going to the
  background and back, notifications (tap to open, cleared when read) and `w4://` links
- `node apps/mobile/scripts/split-tabs-test.mjs [android]`: an app over the chat (half and half), each full screen,
  dragging the bar between them, Back; the tab switcher from a website and from the list, the tab used last first
- `node apps/mobile/scripts/layout-phone-test.mjs [android]`: room layouts on a phone: the
  areas as tabs (a website's page drawn in its tab), editing them as a list
- `node apps/mobile/scripts/layout-devices-test.mjs`: one room's layout, set on the Mac,
  as tabs on the iPhone and Android (same account, new devices)
- `node apps/mobile/scripts/sidebar-phone-test.mjs [iphone|android|both]`: a conversation's
  background and its title bar's pin, Pinned and Recent in your order (finger drags), People
  (find someone by email), the open box (Google for a keyword, + for a conversation), renaming
  a group (press and hold it)
- `node apps/mobile/scripts/passwords-phone-test.mjs [android]`: W4 Passwords in a website tab's native page:
  "Save password?" after signing in, Settings → Passwords, the fill bar fills the form (the test site checks what it
  got), a strong password on a sign-up form
- `node apps/mobile/scripts/ai-phone-test.mjs [android]`: App AI's settings against a fake model the harness host
  serves under `/llm` (`W4_FAKE_LLM_LOG`): off by default, API keys only (a rejected one isn't saved), the model
  picker; only model lists reach the server, and Anthropic gets the web view's browser header
- `node apps/mobile/scripts/demo-phones.mjs`, then `python3 apps/mobile/scripts/compose-demo.py`: the README's demo,
  recorded on both phones at once (Maya on the iPhone invites Ben on Android; Noa's app on both) and composed side by
  side into `docs/screenshots/phones-demo.mp4`
- `node apps/mobile/scripts/demo-mac-phone.mjs`, then `python3 apps/mobile/scripts/compose-mac-demo.py`:
  the Mac and the iPhone in one conversation, recorded at once (the Mac's window with `W4_RECORD`): Noa's
  shortlist with real photos, a like on one device shown on the other, into `docs/screenshots/mac-phone-demo.mp4`
- `node apps/mobile/scripts/folders-devices-test.mjs`: sidebar folders made on the Mac show on
  the iPhone and Android; each phone changes them (press and hold a conversation or a folder:
  add, move, rename, pin, unpin, delete; hold and move to drag) and the Mac shows the result

`W4_HARNESS_PORT` gives a harness run its own step port, so two phones can run at once (the
demos do), and gates keep devices in step: `gate-open:<name>` / `gate-wait:<name>` on the Mac,
`host:gate-open=<name>` / `host:gate-wait=<name>` on a phone (files in `W4_GATES`). Inside an
agent's app, `app-press:<text>@<option>` presses what a person would (through the app runtime,
the frame being sandboxed) and `app-show:` scrolls to it. Not yet: push notifications when the app is closed (APNs / FCM + a push gateway),
screen sharing (WebKit on iOS and Android's WebView can't capture the screen), and what only a
Mac has: importing from Chrome, Dia or Arc (their profiles are on the Mac) and keyboard shortcuts.
Passwords stay on the phone you saved them on until sync (docs/plan/passwords/3-sync.md).

The iOS 26.3 simulator runtime draws no emoji at all (every one is a "?", in Safari too); real
iPhones are fine. For screenshots, use an iOS 18 simulator: `xcodebuild -downloadPlatform iOS
-buildVersion 18.6`, create an iPhone with that runtime, and pass its id as `W4_IOS_SIM`.

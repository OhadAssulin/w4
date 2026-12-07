# Plan 2 — W4 Passwords: password manager and autofill

W4 saves your passwords and fills them in, the way Chrome does: it offers to
save after you sign in, shows your logins in a dropdown under the field,
suggests strong passwords on sign-up forms, and lists them in
Settings → Passwords. Electron has none of this built in, so we build it on
three Electron pieces: a preload script in website frames, a native view for
the dropdown, and `safeStorage` (the macOS keychain).

Phase 1 is what plan 1 (import) needs. Plan 3 syncs this vault. Plan 4 adds
1Password to the same dropdown.

## What's there today

- Websites are `WebContentsView`s (`main/oldweb/tabs.ts`, room-layout areas
  in `oldweb/area-views.ts`), drawn over the UI in the rectangle it reports.
  The UI can't draw on top of a page: for menus and dialogs it hides the page
  and shows a snapshot (`setCovered`). The dropdown therefore needs its own
  native view.
- Website pages have no preload. They're `sandbox: true, contextIsolation: true`.
- Settings tabs: `renderer/src/screens/settings/Settings.tsx`. The address bar:
  `screens/oldweb/AddressBar.tsx`.
- `W4Bridge` (`shared/ipc.ts`) is implemented by both the desktop preload and
  the mobile bridge (`apps/mobile/src/bridge`). New members are optional
  (`passwords?`) until mobile has them (plan 3).

## The vault

- **Item** (format and crypto in a new shared package `packages/vault`, so
  plan 3 and mobile reuse it):
  `{ id, kind: "login" | "never", profile, origins[], username, password, note?, createdAt, updatedAt, lastUsedAt?, timesUsed, version, source? }`.
  `origins[0]` is where it was saved; you can add more ("also use on").
  `source` records where it came from (`chrome:Default`, `dia:Profile 1`).
- **At rest:** each item is encrypted with AES-256-GCM under a **vault key**
  (random 32 bytes), with a random 12-byte nonce and AAD
  `w4.vault.v1:<userId>:<itemId>`. The vault key is wrapped by `safeStorage`
  (the keychain item "W4 Agentic Browser Safe Storage"). The file is
  `userData/vault/items.json`, ciphertext only. This is exactly what plan 3
  uploads.
- **In memory:** the main process keeps a decrypted index (id, profile,
  origins, username, dates), which matching needs. A password is decrypted
  only when it's filled, copied or revealed.
- **Code:** `apps/desktop/src/main/passwords/` (one concern per file, all under 500 lines):
  - `vault.ts`: load, save, add, update, delete; emits changes.
  - `vault-file.ts`: the file, writes (atomic rename, `0600`), the `safeStorage`-wrapped key.
  - `match.ts`: which items fit a frame's origin (below).
  - `sources.ts`: the `CredentialSource` interface (`id`, `label`, `find(origin, profile)`, `secret(ref)`). W4 Passwords is the first source; 1Password is the second (plan 4).
  - `autofill/controller.ts`, `autofill/popup-view.ts`, `autofill/save-offers.ts`, `autofill/generator.ts`.
  - `ipc.ts`: the IPC for Settings → Passwords.

## Matching

Like Chrome's signon realms:

- **Exact:** the same scheme, host and port as one of the item's origins.
  These come first.
- **Same site:** the same registrable domain (via the public suffix list, with
  `tldts`), e.g. `login.example.com` for `www.example.com`. Shown with the
  host it's from ("from login.example.com"), never filled automatically.
- **http → https:** a login saved on `http://` is offered on `https://` for
  the same host, never the reverse.
- **No match:** IP addresses and `localhost` match exactly only, and
  `android://` items never match.
- Affiliated sites (Google's list saying youtube.com uses google.com logins)
  are out of scope; "also use on" covers them by hand.

## Autofill

### Finding login forms (preload in every website frame)

- Each website session registers one preload:
  `session.registerPreloadScript({ type: "frame", id: "w4-autofill", filePath })`
  in `webSession()`, so tabs and room-layout areas both have it. It runs in
  the isolated world in every frame, including iframes, and gets only
  `ipcRenderer`. It exposes nothing to the page (no `contextBridge`).
- **Classification** (in `packages/vault/src/dom/`, shared with mobile in plan 3):
  - Password fields are visible `input[type=password]`.
  - The username field is `autocomplete="username"` / `"email"`, else the
    nearest visible text or email input before the password field in the
    same form or container.
  - A form is a **sign-up or change** form when it has
    `autocomplete="new-password"` or two password fields; otherwise it's a
    **sign-in** form.
  - **Username first:** a username alone on one page, then a password on the
    next. The username is remembered per tab for the next page.
  - A `MutationObserver` catches forms that single-page apps add later; open shadow roots are searched too.
- When a login field gets focus, the preload sends `autofill:focus` with the
  field's kind and its rectangle. The main process takes the frame's origin
  from `event.senderFrame`, never from the message.

### The dropdown (its own native view)

- `popup-view.ts`: one small `WebContentsView` per window, loading a trusted
  W4 page (a second renderer entry, `autofill.html`, no network). It's added
  last, so it's above the tab. It's placed under the field: tab bounds plus
  the field's rectangle. Iframes inside the page add their offset (worked out
  from the parent frames). Cross-origin iframes we can't locate get the
  address-bar key instead.
- It shows: logins that match (favicon, username, "from login.example.com"
  for same-site ones), 1Password's matches in their own section (plan 4),
  "Use a strong password" on sign-up forms, and "Manage passwords…".
- **Keyboard:** the page keeps focus. While the dropdown is open, the preload
  sends ↑ ↓ Enter Esc to the main process instead of the page.
- **Key in the address bar:** `AddressBar.tsx` shows a key while the page has
  a login form and you have logins for it. Clicking it opens the same list
  (anchored under the key). This always works, wherever the field is.

### Filling

- Only after you pick a login in the dropdown (or the key), never on page
  load: this protects against invisible forms that harvest autofilled
  passwords.
- The main process sends `autofill:fill { username, password }` to that one
  frame (`webContents.sendToFrame`), and only if the frame's origin still
  matches the item (it's checked again at fill time).
- The preload sets values with the native `value` setter and fires
  `input`/`change` (React, Vue and the rest notice), then focuses the next
  field.
- `timesUsed` and `lastUsedAt` update. `secret()` decrypts just that item.
- **Agent watching:** if an agent has page access to this tab, W4 asks first
  ("Fill your password? Scout can see this page").

### Save and update prompts

- The preload notices a sign-in or sign-up being sent: a form submit, Enter
  in a password field, a click on the form's button, or the password field
  disappearing after you typed in it (single-page apps). It sends
  `autofill:submitted { username, password, formKind }`.
- `save-offers.ts` keeps that for 2 minutes, then decides:
  - a new login → **Save**
  - a different password for a known username → **Update**
  - an unchanged password, or a site on the never-save list → nothing
- The offer appears in the W4 UI as a bar under the address bar, which
  doesn't cover the page: *"Save password for github.com? ava@example.com
  [Save] [Never for this site] [×]"*. The page is pushed down while it shows
  (the UI already reports the page's rectangle). Plan 4 adds "Save to:
  W4 / 1Password".
- The pending password stays in the main process. The bar only gets the site
  and the username.

### Strong passwords

- On sign-up and change forms, the dropdown offers "Use a strong password".
  It's 20 characters from a set that avoids look-alikes, made with
  `crypto.randomInt`, and it respects `maxlength`, `minlength` and simple
  `pattern`s.
- Picking it fills the new-password and confirm fields and creates the save
  offer right away, so the password is kept even if the sign-up fails.

## Settings → Passwords

- A new tab between Security and Appearance. It holds:
  - a search box and a list by site (favicon, site, username), filtered to
    the current profile, with a switch to see all profiles
  - item details: username, a hidden password, notes, sites; edit, delete,
    move to another profile
  - a "Never saved" list
  - Import (plan 1) and Export CSV
- **Show, copy and export** ask for Touch ID first
  (`systemPreferences.promptTouchID("show the password for github.com")`).
  Once you pass, it holds for 1 minute.
- **Copy** happens in the main process (`clipboard`), so the password never
  reaches the UI. The clipboard is cleared after 60 s if it still holds it.
- The renderer receives the index only (`passwords:list`, `passwords:changed`),
  plus a plaintext password after a passed "Show".

## Phases

1. **The vault:** `packages/vault` (format, AES-GCM), `vault.ts`, Settings →
   Passwords (list, add, edit, delete, show and copy with Touch ID). Plan 1
   can start once this is done.
2. **Detection and the key:** the preload, classification, the address-bar
   key, filling from it.
3. **The dropdown:** the native view, placement (with iframes), the keyboard.
4. **Save and update** prompts, never-save.
5. **Strong passwords.**
6. **Later:** password checkup (weak, reused), breach checks (an outside
   service, so ask first), one-time codes (fill from 1Password in plan 4),
   address and card autofill (with plan 1's `Web Data`), passkeys (see below).

## Tests

- **Unit:** matching (exact, same site, http → https, IPs, `android://`);
  vault encrypt and decrypt round trips; tampered ciphertext and a swapped
  item id are rejected (AAD); dedupe; the generator honours `maxlength` and
  `pattern`; save-offer decisions (new, update, unchanged, never).
- **Classification:** fixture pages run in the real app (the harness).
  vitest's environment is `node` here, and the shared DOM code also runs on mobile.
- **Harness (`apps/desktop/scripts/passwords-test.mjs`):** a local site with
  six pages: plain sign-in, single-page-app sign-in, username first, sign-up
  (`new-password`), a sign-in in a same-origin iframe, and one in a
  cross-origin iframe. Steps:
  1. Sign in, then **Save**. The bar appears and Settings lists the login.
  2. Reload, open the dropdown, pick the login, submit. The server receives
     the right username and password.
  3. Change the password, then **Update**.
  4. **Never** for this site: no more offers.
  5. Sign up with a strong password. It's saved and was filled in both fields.
  6. In the cross-origin iframe, the address-bar key offers the login.
  7. A page on another origin is offered nothing.

  New harness steps: `autofill-open`, `autofill-pick:<username>`, `save-bar:<button>`.

## Risks

- **Form heuristics are a long tail.** Chrome has years of them. Keep the
  classifier small and data-driven, and log misses (site and shape, never
  values) in dev builds.
- **Passkeys:** WebAuthn with Touch ID or iCloud Keychain has been weak in
  Electron, and on macOS browsers need an Apple entitlement for it. Spike this
  early. More and more sites ask for passkeys first.
- **A view above the page:** the dropdown must follow scroll and resize, and
  disappear when the page covers it. Send scroll and resize events from the
  preload, rate-limited.

## Status (2026-12-07): phases 1–5 built

- **Shared core, `packages/vault`:**
  - The item format and AES-GCM.
  - Matching (with `tldts`).
  - Strong passwords.
  - Login-form detection and filling (`@w4/vault/dom`).
- **Main process, `apps/desktop/src/main/passwords/`:**
  - `vault-store.ts`, `vault-file.ts` and `vault.ts` (one vault per account).
  - `autofill/controller.ts`, `autofill/popup-view.ts` and `autofill/offers.ts`.
  - `ipc.ts`, `touch-id.ts`, and `harness-steps.ts` (the `pw-*` harness steps).
- **Pages:**
  - The website preload is `src/preload/autofill.ts`, registered on every website session. `nodeIntegrationInSubFrames` lets it run in iframes; Node itself stays off in every frame, since pages are sandboxed.
  - The dropdown is `src/renderer/autofill.html` with `src/preload/popup.ts`.
- **UI:** Settings → Passwords, `SaveBar.tsx` under the address bar, and the key in `AddressBar.tsx`.
- **Tests:**
  - Unit tests: `packages/vault/test/*` (14) and `src/main/passwords/vault-store.test.ts`.
  - `apps/desktop/scripts/passwords-test.mjs` covers: save, a failed sign-in (no offer), the dropdown, ↓ Enter, update, a strong password, a same-origin iframe, the key filling a cross-origin iframe, a single-page-app sign-in, never, and Settings → Show.
- **How it differs from the text above:**
  - **When the save bar shows:** after the sign-in goes through. Either the page navigates and the next page (or frame) on that site has no login form, or the password field goes away (single-page apps). A login form coming back means the sign-in failed, so nothing is offered.
  - **Signing out keeps the vault file.** It's encrypted and per account, and it's this Mac's only copy until plan 3.
  - **No Touch ID:** Macs without it aren't asked, because Electron has no Mac-password prompt.
  - **Room layouts' website areas** fill from the dropdown, but don't show save offers (the bar lives in the Old Web screen).
  - **The "Scout can see this page" confirm** isn't built, because agent page access doesn't exist yet. Add it together with that feature.
- **Not built:**
  - Phase 6: checkup, breach checks, one-time codes, addresses and cards.
  - The passkeys spike.

## Open questions (with the default we'd take)

- **Profiles strictly separate?** Default: yes, like Dia; Settings can move an
  item. Alternative: show other profiles' logins in a second section.
- **Fill on page load** when there's exactly one match (Chrome does on some
  pages)? Default: no, always pick. It's safer.

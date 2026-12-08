# Plan 3 — Your passwords on all your devices, end-to-end encrypted

Passwords saved in W4 on the Mac show up in W4 on your iPhone and Android, and
the other way round. The W4 server stores ciphertext only. Only your devices
can decrypt: the ones you verified (emoji verification), or one where you
typed your recovery key. Then W4 fills passwords in websites on the phone too.

Depends on: plan 2 (the vault and its item format).

## What's there today

- **Recovery:** Matrix secret storage (SSSS) protected by your recovery key,
  set up at onboarding (`bootstrapEncryption()` in
  `renderer/src/core/matrix/crypto.ts`). A new device unlocks it with the key
  (`recoverWithKey`) or gets verified by emoji (SAS) from another device.
- **Own devices only:** `core/continuity/handoff.ts` already sends Olm-encrypted
  to-device messages (`w4.handoff`) only to your own cross-signing-verified
  devices. The vault key travels the same way.
- **API:** the W4 API (`services/api`, Fastify + Postgres) has `auth: "user"`
  routes and a per-account event stream (`social/events.ts`, `publish()`).
  The desktop reaches it from the main process (`main/api-proxy.ts`), where
  the vault lives.
- **Mobile:** the same UI in WKWebView / Android WebView (Capacitor). Website
  tabs are native web views (`apps/mobile/native/WebTabsPlugin.swift`,
  `…/WebTabsPlugin.java`), one data store per profile. Secrets go in
  `@aparajita/capacitor-secure-storage` (Keychain / Keystore).
- **Phone vault and autofill, before sync (phases 4 and 5, on each phone alone):**
  `apps/mobile/src/bridge/passwords` implements the `passwords` bridge with the
  desktop's `VaultStore` and `Offers` (the same item format), the vault key in
  secure storage, the sealed items in Preferences, and Face ID / the fingerprint
  (`@aparajita/capacitor-biometric-auth`) before showing, copying, exporting or
  each fill. The page script is `@w4/vault/dom`'s `runAutofill`, shared with the
  desktop preload: on iPhone in its own `WKContentWorld` (`native/WebAutofill.swift`),
  on Android through `addDocumentStartJavaScript` and `addWebMessageListener`
  (`WebAutofill.java`). The phone's fill bar (above the page) replaces the
  dropdown. Sync then only has to move VK and the items between devices.

## Design

### Keys

- **Vault key (VK):** the random 32-byte key from plan 2, one per account.
  Each item is AES-256-GCM under a subkey, HKDF-SHA256(VK, `"w4.vault.items.v1"`),
  with the AAD from plan 2 (`w4.vault.v1:<userId>:<itemId>`), so the server
  can't swap one item's ciphertext for another's.
- **Recovery:** VK is stored as a secret in Matrix secret storage,
  `ai.w4.vault.v1`, encrypted with the secret-storage key that your recovery
  key unlocks (`mx().secretStorage.store` / `.get`). The name is typed by
  adding it to matrix-js-sdk's `SecretStorageAccountDataEvents` interface
  (declaration merging). A device where you type the recovery key gets VK
  from there.
- **Verified devices:** after emoji verification, the new device asks for
  `w4.vault.key.request`, sent to your own verified devices. One of them
  answers `w4.vault.key`, Olm-encrypted, to that device only. Both ends check
  that the other device is **yours and cross-signing-verified**
  (`getDeviceVerificationStatus(...).crossSigningVerified`), as `handoff.ts`
  does. No recovery key needed on the phone.
- **On the device:** desktop wraps VK with `safeStorage` (plan 2); phones keep
  it in the Keychain / Keystore. Autofill works before Matrix has even started.
- **The first device to sync** makes VK and stores it in secret storage. That
  needs the secret-storage key in memory, which is the case right after
  onboarding or recovery. Otherwise W4 asks for the recovery key once
  (`RecoveryKeyModal`).
- **Gotcha:** `resetRecoveryKey()` rebuilds secret storage, and matrix-js-sdk
  only re-saves the secrets it knows about (cross-signing, key backup). It
  must store `ai.w4.vault.v1` again too. Add that to `resetRecoveryKey` and
  test it.

### The server: ciphertext items with revisions

Why the W4 API and not Matrix:
- Matrix state events aren't encrypted.
- Account data holds about 64 KB per event, too small for a vault.
- A timeline of edits needs compaction.
- Megolm room keys go to all of a member's devices unless every room is set otherwise.

So Matrix keeps the key (secret storage, Olm), and the API keeps the items.

- **Migration** `services/api/migrations/007_vault.sql`:

  ```sql
  create table vault_state (
    account_id uuid primary key references accounts(id) on delete cascade,
    rev bigint not null default 0,          -- bumps on every change
    key_id text not null                     -- which VK the items use (rotation)
  );
  create table vault_items (
    account_id uuid not null references accounts(id) on delete cascade,
    item_id uuid not null,
    rev bigint not null,                     -- vault_state.rev when last written
    ciphertext bytea,                        -- null once deleted (a tombstone)
    updated_at timestamptz not null default now(),
    primary key (account_id, item_id)
  );
  create index on vault_items (account_id, rev);
  ```

- **Routes** (`services/api/src/vault/routes.ts` and `repo.ts`), all
  `auth: "user"`. Agent principals are refused even where `any` would let them in.

  | Route | What |
  |---|---|
  | `GET /v1/vault?since=<rev>` | `{ rev, keyId, items: [{ id, rev, ciphertext \| null }] }`, 500 at a time |
  | `PUT /v1/vault/items/:id` `{ ciphertext, baseRev }` | Write if the item's `rev` is still `baseRev`, else `409` with the current one |
  | `DELETE /v1/vault/items/:id` `{ baseRev }` | Tombstone |
  | `POST /v1/vault/rotate` `{ keyId, items }` | Replace every item at once (one transaction) under a new key |

- **Live updates:** after a write, `publish(accountId, { type: "vault.changed", rev })`
  on the existing event stream, so your other devices fetch right away.
- **Limits:** 5,000 items, 16 KB each, the API's rate limits. The body limit
  (256 KB) is fine for single items. `rotate` gets its own, larger limit.
- **What the server learns:** how many items, their sizes, and when they
  change. Plaintext is padded to 256-byte steps so sizes say little. It never
  learns sites, usernames or passwords.

### Sync engine (shared, in `packages/vault`)

- WebCrypto only (`crypto.subtle`): Node 24 in the desktop main process,
  WKWebView and Android WebView on phones, so one implementation.
- Transport and storage are passed in. Desktop uses `api-proxy` and
  `vault-file.ts`; mobile uses the bridge's API call and Preferences
  (ciphertext) + secure storage (VK).
- **Pull:** `GET ?since=` the last rev, decrypt, merge.
- **Push:** queued local changes, `PUT` with `baseRev`. On `409`, pull,
  merge, retry. Offline changes wait in the queue.
- **Merge:** each item carries `version` and `updatedAt` inside the
  ciphertext. The newer write wins. A delete wins over an older edit, and an
  edit made after a delete brings the item back.
- **Rollback check:** the device remembers the highest `version` it has seen
  for each item and refuses an older one from the server. That stops the
  server from serving an old password. Hiding a newer change entirely is a
  limit we accept and document.

### Rotation and removed devices

- Settings → Passwords → "Rotate encryption key" (also offered after you
  remove a device in Security): make VK′, re-encrypt everything, `rotate`,
  store VK′ in secret storage, send it to your remaining verified devices.
- A removed device keeps whatever it already decrypted. The dialog says so
  and suggests changing important passwords.
- **Sign out** (`SignOutModal`) deletes this device's items, queue and VK.

## Desktop changes

- `main/passwords/sync.ts`: runs the engine on startup, on `vault.changed`
  and after local edits. Tokens come from the session the UI saves, as
  `api-proxy` already does.
- **VK reaching main:** the renderer, where Matrix lives, gets VK (secret
  storage or a verified device) and hands it over once with
  `passwords:set-vault-key`. Main wraps it with `safeStorage` and the
  renderer forgets it.
- `core/matrix/vault-key.ts` (renderer): store and get the secret, answer
  `w4.vault.key.request`, and ask after a verification. It's modelled on
  `handoff.ts`.
- **Settings → Passwords:** "On all your devices · end-to-end encrypted",
  the last sync, devices that can read your passwords (your verified ones),
  and the rotate button.

## Mobile

### The vault on the phone

- `apps/mobile/src/bridge/passwords.ts` implements the `passwords` bridge with
  the shared engine. Settings → Passwords is the same screen as desktop. Show
  and copy ask for Face ID / fingerprint (a small native plugin around
  LocalAuthentication / BiometricPrompt, or the secure-storage plugin's
  biometric option).

### Autofill in W4's website tabs

The detection code is `packages/vault/src/dom/`, built as a single script for injection.

- **iPhone** (`WebTabsPlugin.swift`):
  - A `WKUserScript` at document start, in every frame, in its own
    `WKContentWorld` (isolated from the page, like Electron's isolated world),
    with a message handler in that world.
  - When a login field is focused, a native bar above the keyboard shows
    matching logins.
  - Tap → Face ID → the plugin fills through the same world. The frame's
    origin comes from `WKScriptMessage.frameInfo.securityOrigin`, not from
    the message.
- **Android** (`WebTabsPlugin.java`):
  - `WebViewCompat.addDocumentStartJavaScript` and `addWebMessageListener`
    (androidx.webkit, which the plugin already uses for `ProfileStore`).
  - Android has no isolated world, so the page can see the listener. The
    messages from the page are therefore only hints ("a login field is
    focused"). The origin comes from `onPostMessage`'s `sourceOrigin`.
  - Logins reach the page only after you tap one and pass the fingerprint
    prompt.
- Save and update offers on the phone: the same rules as desktop, shown as a
  bottom sheet.

### Later: W4 passwords in every app

An iOS AutoFill credential provider extension (`ASCredentialProviderViewController`)
and an Android `AutofillService` would put W4 Passwords in Safari, Chrome and
other apps. They need an app group / shared keychain holding VK and the
ciphertext cache. That's a milestone of its own.

## Phases

1. **Server:** migration, routes, `vault.changed`, API tests (including:
   agents refused, `409` on a stale `baseRev`, `rotate` is atomic).
2. **Keys:** VK in secret storage, the Olm request and answer, verified-only
   checks, the `resetRecoveryKey` fix.
3. **Desktop sync:** the engine in `packages/vault`, `main/passwords/sync.ts`,
   the Settings status. Turning it on uploads plan 2's items as they are
   (same format).
4. **Phone vault:** the bridge, Settings → Passwords on iPhone and Android.
5. **Phone autofill:** iPhone, then Android.
6. **Rotation**, and the removed-device flow.

## Tests

- **API (vitest, `services/api/test/vault.test.ts`):**
  - only the owner can read or write
  - agent tokens are refused
  - `since` paging works
  - `409` on a stale write
  - tombstones are returned to `since` readers
  - `rotate` is all or nothing
  - limits are enforced
- **Engine (`packages/vault`):**
  - two simulated devices editing offline then syncing (newer wins, delete
    rules)
  - a rolled-back item is refused
  - a ciphertext moved to another item id fails to decrypt
  - rotation
- **End to end:**
  - `apps/desktop/scripts/vault-sync-test.mjs`: two desktop instances, the
    second verified by emoji. A password saved on the first is filled on the
    second, with no recovery key typed.
  - The same with the recovery key instead. An unverified third device gets
    nothing.
  - `apps/mobile/scripts/passwords-sync-test.mjs`, built on
    `three-devices-test.mjs`: save on the Mac, fill on the iPhone simulator,
    delete on Android, gone on the Mac.
- **Server-side check:** Postgres holds no plaintext. The test greps a
  database dump for the usernames and passwords it saved.

## Open questions (with the default we'd take)

- **Sync on by default** once your account has a recovery key? Default: yes,
  with the status line in Settings. Alternative: a switch, off at first.
- **Phones fill only after Face ID / fingerprint?** Default: yes, each time,
  as iOS does for its own passwords. Desktop doesn't ask per fill: the Mac is
  unlocked and the dropdown pick is the consent, as in Chrome.

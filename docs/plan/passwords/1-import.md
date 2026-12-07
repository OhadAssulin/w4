# Plan 1 — Import from Chrome, Dia and Arc

Bring a browser profile into a W4 profile: **passwords**, **sign-ins**
(cookies, so you're signed in to the same sites), **bookmarks** and
**history**. Chrome, Dia and Arc store profiles the same way (they're all
Chromium), so one importer reads all three. Brave, Edge, Vivaldi and Chromium
come almost for free later.

Depends on: plan 2 phase 1 (the vault that imported passwords go into).

## What's there today

- Each W4 profile has its own website session: `partitionFor(profile)` in
  `apps/desktop/src/main/oldweb/tabs.ts` (`persist:oldweb`, `persist:oldweb-<id>`).
  Cookies imported into that partition sign you in in that profile's tabs.
- History for the ⌘T box: `oldweb/history.ts` (`userData/oldweb-history.json`, 2,000 entries max).
- Pinned websites sync as account data `w4.sites` (`SitesSync`, 100 max).
- Profiles: `createProfile()` in `renderer/src/core/profiles.ts`, synced in `w4.sidebar`.
- Nothing reads another browser's data yet.

## Where the data is (macOS)

| Browser | User data folder (under `~/Library/Application Support/`) | Keychain item (service / account) |
|---|---|---|
| Chrome | `Google/Chrome` | `Chrome Safe Storage` / `Chrome` |
| Dia | `Dia/User Data` | `Dia Safe Storage` / `Dia` |
| Arc | `Arc/User Data` | `Arc Safe Storage` / `Arc` |
| Later: Brave, Edge, Chromium, Vivaldi | `BraveSoftware/Brave-Browser`, `Microsoft Edge`, `Chromium`, `Vivaldi` | `<Name> Safe Storage` / `<Name>` |

In each folder:

- `Local State` (JSON): `profile.info_cache` lists the profiles (`Default`,
  `Profile 1`, …) with their names and avatars. Dia also keeps
  `../StorableProfileContainers.json` (`{ containers, version }`); use it for
  Dia's own profile names and colours when it's there.
- Per profile folder:
  - `Login Data` and `Login Data For Account` (SQLite, table `logins`): passwords
    saved on this device, and passwords saved to the Google account. Import both.
  - `Cookies` (SQLite, table `cookies`).
  - `Bookmarks` (JSON tree: `roots.bookmark_bar`, `roots.other`, `roots.synced`).
  - `History` (SQLite, table `urls`).

## Decrypting

Chrome on macOS encrypts password and cookie values with one key per browser:

1. Read the keychain secret (`Chrome Safe Storage`). macOS asks you once:
   *"W4 wants to use your confidential information stored in 'Chrome Safe
   Storage'"*: you type your Mac password and choose **Allow**.
2. key = PBKDF2-HMAC-SHA1(secret, salt `"saltysalt"`, 1003 iterations, 16 bytes).
3. Values start with `v10`; the rest is AES-128-CBC with an IV of 16 spaces
   (`0x20`), PKCS#7 padding.
4. Cookies DB version ≥ 24 (Chrome and Dia are at 24 on this Mac): the
   plaintext starts with SHA-256(`host_key`), 32 bytes. Strip it, and check
   it matches: that's how we know the key is right.

The keychain read uses `@napi-rs/keyring` (a Rust/N-API module, so no Electron
rebuild needed), so the prompt names W4. Don't shell out to `security`: the
prompt would name `security`, and "Always Allow" there would let any process
read Chrome's key without asking.

The key stays in memory for the import only and is never stored.

## What each piece becomes

| From | Into W4 | Notes |
|---|---|---|
| `logins` rows | Vault items (plan 2) in the target profile | `signon_realm` → origin; `username_value`; decrypted `password_value`; `date_created`, `date_last_used`, `times_used`. Skip federated (`federation_url` set) and empty passwords. `blacklisted_by_user = 1` → the profile's "never save" list. `android://` realms are kept but don't match websites. |
| `cookies` rows | `session.cookies.set()` in `partitionFor(profile)` | Persistent and unexpired only. `host_key` starting with `.` → `domain`; otherwise host-only (no `domain`; `__Host-` cookies always host-only). `is_secure`, `is_httponly`; `samesite` −1/0/1/2 → `unspecified`/`no_restriction`/`lax`/`strict`; `expires_utc` → seconds. Skip partitioned cookies (`top_frame_site_key` set). |
| Bookmarks bar | Pinned websites in the target profile (they sync via `w4.sites`) | Top level of the bar only, up to the room left under the 100-site limit. Everything else isn't pinned (see below). |
| All bookmarks | A bookmarks index for the ⌘T box | New `oldweb/bookmarks.ts` next to `history.ts`, searched together with history. |
| `urls` rows | `oldweb-history.json` | Top 2,000 by visits and recency, merged with what's there (new `importVisits()` in `history.ts`). |

Chrome times are microseconds since 1601-01-01: ms = t / 1000 − 11,644,473,600,000.

Not imported, and the dialog says so:

- **Extensions:** they can't run in W4. For 1Password, plan 4.
- **Passkeys:** they live in Google Password Manager or iCloud Keychain, which don't export them.
- **Addresses and cards** (`Web Data`): later, with address and card autofill.
- **Open tabs** (`Sessions/`, a binary format), settings and search engines.

## Mechanics

- **Main process only.** Nothing from another browser goes through the UI.
  New folder `apps/desktop/src/main/import/`:
  - `sources.ts`: known browsers; find their profiles (`Local State`, Dia's containers file); count what's there.
  - `keychain.ts`: the Safe Storage secret (`@napi-rs/keyring`).
  - `chrome-crypto.ts`: key derivation, `v10` decryption, the cookie hash check.
  - `sqlite-snapshot.ts`: copy the DB (with its `-wal` / `-journal`) to a private temp folder (0700), open it read-only with `node:sqlite`, delete it afterwards. This works while the browser is running; nothing is ever written to the browser's files.
  - `passwords.ts`, `cookies.ts`, `bookmarks.ts`, `history.ts`: one file per kind (each well under 500 lines).
  - `run.ts`: runs an import plan, reports progress, returns a summary.
- **IPC:** `import:detect` → browsers, profiles and counts; `import:run(plan)` →
  progress events, then a summary. The plan says which source profile goes to
  which W4 profile and which kinds to bring.
- **Again is safe.** Re-running updates instead of duplicating: passwords by
  (profile, origin, username), with the newer `date_password_modified` winning;
  pinned sites by URL; history merges visits.
- **Cookie encryption at rest.** Imported cookies are real sign-ins, so
  packaged builds turn on Electron's cookie-encryption fuse
  (`"electronFuses": { "enableCookieEncryption": true }` in `build` in
  `apps/desktop/package.json`; electron-builder 26 supports it), so W4's
  cookie store is encrypted with W4's own keychain item. Ship it in the same
  release as cookie import. Check on a copy of a real W4 profile what happens
  to cookies stored before the fuse was on: whether they carry over or
  everyone signs in again once.

## The UI

- **Where you start:** Settings → Passwords → "Import from another browser…",
  a card on the Old Web start page (`screens/oldweb/StartPage.tsx`) while
  you have no passwords, and an optional onboarding step.
- **The dialog:**
  1. The browsers found, each with its profiles (name, avatar), and per
     profile how many passwords, sign-ins, bookmarks and history entries it has.
  2. For each profile you bring: which W4 profile it goes to. The default is
     the profile with the same name, then Personal for `Default`, otherwise a
     new W4 profile named after it (`createProfile`).
  3. Checkboxes: Passwords, Sign-ins, Bookmarks, History (all on).
  4. Import. The keychain prompt appears once per browser; the dialog
     explains it first ("macOS will ask for your Mac password so W4 can read
     Chrome's passwords. W4 never stores it").
  5. Summary: "312 passwords, signed in to 140 sites, 24 bookmarks pinned,
     1,204 history entries. 9 skipped (why)".
- **Sign-ins caveat:** Google is moving to sign-in cookies tied to the device
  they were made on. Google accounts may ask you to sign in again; everything
  else stays signed in.

## Phases

1. **Detect:** `import:detect` and the dialog's first screen, with counts. No decryption yet.
2. **Passwords** into the vault (needs plan 2 phase 1). The keychain read, decryption, dedupe.
3. **Sign-ins:** cookies into the profile's partition; the cookie-encryption fuse.
4. **Bookmarks and history:** pinned sites, the ⌘T index.
5. **More browsers:** Brave, Edge, Vivaldi, Chromium (only the table grows). Arc
   extra: Arc's spaces and pinned tabs (`StorableSidebar.json`) → W4 profiles
   and pinned sites.
6. **Windows** (if W4 ships there): Chrome 127+ uses app-bound encryption,
   which blocks other apps from its cookies and passwords. Passwords then come
   from Chrome's CSV export instead (import CSV in Settings → Passwords; worth
   having on macOS too).

## Tests

- **Unit (vitest, `src/main/import/*.test.ts`):** key derivation and `v10`
  decryption against values encrypted in the test with a known key; the
  cookie hash check (right key, wrong key); time conversion; cookie mapping
  (domain vs host-only, `__Host-`, SameSite, expiry, partitioned skipped);
  dedupe rules; bookmark-bar flattening and the 100-site limit.
- **Fixture profiles:** `scripts/lib/fake-chromium-profile.mjs` writes a
  Chrome-shaped folder (`Local State`, `Login Data`, `Cookies`, `Bookmarks`,
  `History`) using Chrome's real schema, encrypted with a fixed test secret.
  The harness points the importer at it (`W4_IMPORT_ROOTS`) and supplies the
  secret (`W4_IMPORT_TEST_SECRET`, honoured only when `config.harness`).
- **Harness (`apps/desktop/scripts/import-test.mjs`):** a local test site sets
  a session cookie in the fixture; import into Personal and a new "Work"
  profile; then: the site greets you as signed in (its server sees the
  imported cookie), Settings → Passwords lists the imported logins, the
  bookmark-bar sites are pinned, ⌘T finds a history page, a second import
  adds nothing.
- **By hand, once per release:** import from the real Chrome and Dia on a Mac
  (the keychain prompt, real counts, a few real sites signed in).

## Status (2026-12-07): built, phases 1–4 and the more-browsers table

- **Where:** `apps/desktop/src/main/import/`.
  - `sources.ts`: Chrome, Dia, Arc, Brave, Edge, Chromium, Vivaldi.
  - `keychain.ts`: `@napi-rs/keyring`, async, so the main process doesn't freeze while the prompt is up.
  - `chrome-crypto.ts`, `sqlite-snapshot.ts`, then `logins.ts`, `cookies.ts`, `bookmarks.ts`, `history.ts` and `run.ts`.
  - `sinks.ts` hands the data to the vault, the profile's session, pinned sites (`TabManager.addPinned`, 100 max), `oldweb/bookmarks.ts` and `importVisits` in `oldweb/history.ts`.
- **UI:**
  - Settings → Passwords → Import… (`screens/settings/passwords/ImportPanel.tsx`).
  - The Old Web start page's "Bring your passwords and sign-ins from Chrome, Dia or Arc" link, shown while you have no passwords.
- **Packaged builds:** they turn on cookie encryption (`electronFuses.enableCookieEncryption` in `apps/desktop/package.json`).
- **Tests:**
  - 23 unit tests in `src/main/import/*.test.ts`.
  - `apps/desktop/scripts/import-test.mjs`: fake Chrome and Dia profiles (`scripts/lib/fake-chromium-profile.mjs`, Chrome's real schemas) through the real app.
- **Decisions taken:** the defaults above.
  - Bookmarks: the bar's top level is pinned, and everything else is searchable in ⌘T.
  - Target profile: the one with the same name, else Personal for `Default`, else a new profile.
  - Sign-ins: on.
  - Dia's `StorableProfileContainers.json` is empty on the Mac checked, so names come from `Local State`.
- **Not checked yet:**
  - **By hand:** a real keychain prompt and a real Chrome or Dia profile.
  - **In a packaged build:** the cookie-encryption fuse.
- **Not built:**
  - CSV import (phase 6).
  - Arc's spaces and pinned tabs.
  - Windows.

## Open questions (with the default we'd take)

- **Bookmarks beyond the bar:** pin only the bar's top level, and put the rest
  in ⌘T (default)? Or recreate bookmark folders as sidebar folders? Folders
  hold conversations today.
- **Which profile:** match by name (default), or always ask?
- **Sign-ins on by default?** They're the most useful part, and the most
  sensitive. Default: on, with the sentence above about what it means.

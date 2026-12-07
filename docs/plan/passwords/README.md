# Passwords and browser import

Goal: W4 behaves like the Chromium browsers you already use. You bring your
Chrome, Dia or Arc profile in (passwords, sign-ins, bookmarks, history), W4
saves and fills passwords like Chrome does, your passwords follow you to W4 on
your phones (end-to-end encrypted), and 1Password fills in W4 too.

We stay on Electron (see the decision below). Websites already see Chrome's
user agent (`apps/desktop/src/main/oldweb/user-agent.ts`), so sites that turn
Electron away, like Google's sign-in, let W4 in.

## The four plans

| # | Plan | What you get |
|---|---|---|
| 1 | [Import from Chrome / Dia / Arc](1-import.md) | Your passwords, sign-ins (cookies), bookmarks and history, each browser profile into a W4 profile |
| 2 | [Password manager and autofill](2-password-manager.md) | W4 Passwords: save prompts, a fill dropdown, strong passwords, Settings → Passwords |
| 3 | [Sync to your other devices](3-sync.md) | The same passwords on your iPhone and Android, end-to-end encrypted; the server stores ciphertext only |
| 4 | [1Password as a second source](4-1password.md) | 1Password logins in the same fill dropdown, through the `op` CLI and Touch ID |

## How the pieces fit

```
 Sources                         Main process (desktop)                     Website (tab / area)
 ┌───────────────┐   import    ┌──────────────────────────────┐  fill    ┌──────────────────────┐
 │ Chrome / Dia /│ ──────────▶ │ Vault (W4 Passwords)         │ ───────▶ │ autofill preload     │
 │ Arc profiles  │  (plan 1)   │  items encrypted (vault key) │          │ (isolated world):    │
 └───────────────┘             │  ▲            │ sync (plan 3)│ ◀─────── │ finds login forms,   │
 ┌───────────────┐   op CLI    │  │            ▼              │ fields,  │ sees submits         │
 │ 1Password app │ ──────────▶ │ CredentialSource: "w4",      │ submits  └──────────────────────┘
 │ (Touch ID)    │  (plan 4)   │   "1password"                │          ┌──────────────────────┐
 └───────────────┘             │ Matcher (origin, site, PSL)  │ ───────▶ │ fill dropdown        │
                               │ Autofill controller          │          │ (its own native view)│
                               └──────────────────────────────┘          └──────────────────────┘
                                         │  ciphertext only
                                         ▼
                               W4 API /v1/vault  ◀──────▶  W4 on iPhone / Android (plan 3)
```

The decisions shared by all four plans:

- **One fill path, several sources.** The autofill controller asks every
  `CredentialSource` (W4 Passwords, 1Password) for matches and shows them in
  one dropdown. Plans 1 and 3 feed the W4 source, plan 4 adds a source.
- **Secrets stay in the main process.** The W4 UI (renderer) gets usernames
  and sites; a password reaches it only when you ask to see one (after Touch
  ID). Copy happens in the main process. Pages get a password only when you
  pick it in W4's own dropdown, never on page load.
- **One item format from day one.** Plan 2 stores items exactly as plan 3
  syncs them (AES-256-GCM under a vault key; the format lives in
  `packages/vault`), so turning sync on later is an upload, not a migration.
- **Per profile, like Dia.** Every item belongs to a W4 profile (Personal,
  Work…), as website logins already do (`persist:oldweb-<profile>`). A tab
  fills from its own profile's passwords.
- **Agents never see the vault.** No agent API reads it. A page an agent can
  see (Old Web's "let the agent see this page") gets a confirm before W4 fills
  it, because a filled field is readable through the page.

## Order to build

1. **Plan 2, phase 1:** the vault, its file format, Settings → Passwords (list, add, edit, delete).
2. **Plan 1:** import, writing into that vault (plus cookies, bookmarks, history).
3. **Plan 2, phases 2–5:** autofill: detection, the dropdown, save and update prompts, strong passwords.
4. **Plan 4:** 1Password in the dropdown.
5. **Plan 3:** the vault key in secret storage, the `/v1/vault` API, sync, then mobile autofill.

Plan 3 comes last because nothing before it needs the server, and plan 2's
format already fits it. Plan 4 can also go before plan 2's prompts: it only
needs detection and the dropdown.

## Why Electron, not a Chromium fork

A fork would give us Chrome's password manager and full extension support
(the 1Password extension). It costs a 100 GB+ checkout, multi-hour builds, a
rebase on every Chrome release (every 4 weeks), and moving W4's whole shell
(React UI, `w4app:` apps, the IPC bridge) into Chromium's UI layer, all for the
browser half of a messenger. Import is the same work in both (Chromium's
importer covers Safari and Firefox only; Brave and Arc wrote their own Chrome
import). Electron supports only some extension APIs: no `chrome.action`
popups, `contextMenus`, `windows` or native messaging, and full compatibility
is a stated non-goal. So 1Password comes in through its CLI (plan 4) instead.
We'd revisit if W4 needed the whole Chrome Web Store.

## Checked on a real Mac (2026-12-07)

- Electron 45.5.0 = Chromium 156, Node 24.22. `node:sqlite` works in the
  main process (SQLite 3.54), so no native SQLite module.
- Chrome (`Default`), Dia (`Default`, `Profile 1`) and Arc are installed. Keychain
  items: `Chrome Safe Storage`/`Chrome`, `Dia Safe Storage`/`Dia`,
  `Arc Safe Storage`/`Arc`.
- Chrome and Dia: `Cookies` schema version 24, `Login Data` 43, and a
  separate `Login Data For Account` (passwords saved to the Google account).
- Client hints already say `Chromium` / `Not:A-Brand` (no Electron).
- 1Password CLI `op` 2.32.0 at `/opt/homebrew/bin/op`.

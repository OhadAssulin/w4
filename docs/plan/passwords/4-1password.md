# Plan 4 — 1Password as a second source

Your 1Password logins appear in W4's fill dropdown, next to W4 Passwords,
unlocked with Touch ID through the 1Password app. W4 talks to 1Password
through its CLI, `op`, because Electron can't run the 1Password extension
(no toolbar popups or native messaging).

Depends on: plan 2 phases 2–3 (detection, the dropdown, the
`CredentialSource` interface). It doesn't need plan 2's save prompts or plan 3.

## How `op` works with the app

- You install the CLI (Homebrew `1password-cli`; on this Mac
  `/opt/homebrew/bin/op`, 2.32.0), and turn on 1Password → Settings →
  Developer → **Integrate with 1Password CLI**.
- Then `op` asks the 1Password app to authorize each new caller. You approve
  with Touch ID, and the app shows which app is asking. The authorization
  lasts a while (minutes idle, hours at most, set by 1Password), then asks
  again.
- The commands we need:

  | Purpose | Command | Notes |
  |---|---|---|
  | Accounts | `op account list --format json` | No unlock needed. Empty → not set up |
  | Index | `op item list --categories Login --format json [--account A] [--vault V]` | Titles, vaults, URLs, and usually the username in `additional_information`. No passwords |
  | Fill | `op item get <id> --vault <vaultId> --fields label=username,label=password --reveal --format json` | Only for the login you picked |
  | One-time code | `op item get <id> --otp` | For `autocomplete="one-time-code"` fields |
  | Save | `op item create --category Login …` | The secret goes in through a JSON template on stdin, never in argv |

**Spike first (half a day)** to check on a real account:
- which fields `item list --format json` really returns, URLs and username included
- what the authorization prompt says when W4, not a terminal, starts `op`
- how long it lasts
- that piping a template into `item create` works in 2.32

## Design

- `apps/desktop/src/main/passwords/onepassword/`:
  - `cli.ts`: finds `op` and runs it.
    - Apps opened from the Dock don't get your shell's `PATH`, so it tries
      `/opt/homebrew/bin/op`, `/usr/local/bin/op`, then `PATH`.
    - Runs it with `execFile`, never a shell. 15 s timeout, killed on
      timeout, one call at a time (a call may be waiting for Touch ID).
    - Clean environment: no `OP_SERVICE_ACCOUNT_TOKEN` or `OP_SESSION_*`
      leaking in, so it's always your app's authorization.
    - Output is parsed with zod; unknown fields are ignored.
  - `index.ts`: the login index **in memory only** (id, vault, account,
    title, username, URLs), never written to disk. Loaded the first time a
    login field is focused after launch, refreshed at most every 5 minutes,
    and on "Refresh" in the dropdown. While 1Password is locked, the
    dropdown shows "Unlock 1Password" and nothing more.
  - `source.ts`: a `CredentialSource` (`id: "1password"`).
    - `find(origin, profile)` uses plan 2's `match.ts` on the item URLs.
    - `secret(ref)` runs `op item get … --reveal` for that one item. The
      password goes from `op`'s output straight to `autofill:fill` and isn't
      kept.
- **Profiles:** each W4 profile chooses which 1Password accounts and vaults
  it shows (e.g. Personal → your personal account, Work → the work vaults).
  Default: everything in every profile, until you choose.
- **In the dropdown:**
  - W4 Passwords first, then a "1Password" section (1Password's icon, title,
    username, vault name).
  - "Search 1Password…" for logins without a matching URL. It searches the
    index by title.
  - Picking a 1Password login whose URL doesn't match asks "Add this site to
    the login in 1Password?" (`op item edit … --url`).
- **Saving** (after plan 2 phase 4): the save bar gets "Save to: W4 ·
  1Password ▾". Settings → Passwords → "Save new passwords to" sets the
  default. Updating a login that came from 1Password updates it in 1Password
  (`op item edit` with a template on stdin).
- **One-time codes:** when a page asks for a code
  (`autocomplete="one-time-code"`, or a short numeric field after a sign-in
  W4 just filled from 1Password), the dropdown offers "Code from 1Password".

## Settings → Passwords → Sources

- **W4 Passwords:** on (it can be turned off if you use 1Password only).
- **1Password:** status in plain words, with a button for each step:
  - "Install the 1Password CLI": it shows the Homebrew command and a link
  - "Turn on Integrate with 1Password CLI in 1Password → Settings → Developer"
  - "Connected · 2 accounts · 214 logins", with Disconnect
- Per profile: which accounts and vaults it shows.

## Security

- **No secrets in argv:** process lists are visible to every app, so
  passwords only go through stdin and stdout.
- **Passwords on demand:** `item get --reveal` is called only after you pick
  a login in W4's dropdown, and only for that item. No bulk export, and the
  index has no secrets.
- **Index on demand:** it's fetched only when you're signing in somewhere
  (focus on a login field), not in the background all day.
- **No agents:** `op` is never available to agents. No agent tool, and no
  W4 API route reaches this code.
- **Process attribution:** 1Password's prompt names the app that started
  `op`. In the spike, check that it says W4 (packaged and dev builds), so you
  know what you're approving.

## Mobile

There's no `op` on phones, and none is needed. 1Password is the system's
password autofill on iOS and Android. Check whether the system autofill
appears in W4's website tabs:
- **Android:** WebView supports the autofill framework.
- **iPhone:** whether iOS offers Password AutoFill in a `WKWebView` that isn't
  Safari.

If it does on both, mobile needs nothing. If iOS doesn't, it's a note in
plan 3's "W4 passwords in every app" milestone.

## Alternative to weigh in the spike

The 1Password JavaScript SDK (`@1password/sdk`, 0.6.0) runs in process with
no CLI to install. It's built around service accounts. Check whether its
desktop-app (Touch ID) sign-in is available and stable. If it is, `cli.ts`
becomes a second implementation behind the same `source.ts`, and you don't
need the CLI installed.

## Phases

1. **Spike** (above).
2. **Connect:** finding `op`, accounts, Settings → Sources status.
3. **Fill:** the index, matching, the 1Password section in the dropdown, fill
   on pick.
4. **Search and add a site** to a 1Password login.
5. **Save and update** into 1Password (after plan 2 phase 4).
6. **One-time codes.**

## Tests

- **Unit:** parsing real `op` JSON output, kept as fixtures from the spike
  with values replaced; `PATH` lookup order; argv never contains the secret
  (asserted for every command builder); matching 1Password URLs (with and
  without scheme, as people type them in 1Password); the clean environment.
- **Harness (`apps/desktop/scripts/onepassword-test.mjs`):** a fake `op`
  (`scripts/lib/fake-op.mjs`, picked with `W4_OP_PATH`, only when
  `config.harness`) answers from fixtures and records its calls. The test
  checks that:
  - the dropdown shows the 1Password section for the test site
  - picking fills it, and the site's server gets the right username and
    password
  - exactly one `item get --reveal` ran, for that item
  - nothing ran before a login field was focused
  - a locked 1Password (the fake exits with the "not signed in" error) shows
    "Unlock 1Password"
- **By hand:** a real 1Password account on a Mac. Touch ID prompt, fill,
  save, one-time code.

## Open questions (with the default we'd take)

- **Default save target** when both are on: W4 (default) or 1Password?
- **Show 1Password logins in every profile**, or ask per profile at connect
  time? Default: every profile until you choose.
- **Import 1Password into W4 Passwords** (one-time copy)? Default: no, since
  live access covers it and a copy means two places to update.

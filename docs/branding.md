# Re-branding W4

A W4 server can present its apps under another name, with its own logo and colours.
The server owns the brand: you drop a few files in a folder next to the API, and every
desktop and phone app that connects to that server picks it up. If the folder is
missing or empty, everything stays W4.

## Quick start

```bash
mkdir -p ~/.w4/brand
cat > ~/.w4/brand/brand.json <<'EOF'
{
  "name": "Acme",
  "fullName": "Acme Browser",
  "tagline": "Your team, your agents, one conversation",
  "accent": "#0f766e",
  "accentDark": "#5eead4"
}
EOF
cp ~/Downloads/acme-logo.svg      ~/.w4/brand/logo.svg
cp ~/Downloads/acme-logo-dark.svg ~/.w4/brand/logo-dark.svg   # optional
cp ~/Downloads/acme-icon.png      ~/.w4/brand/icon.png        # optional, square

curl -s http://localhost:8787/branding | jq '{name, accent, logo: (.logo != null)}'
```

The API reads the folder again every few seconds, so you don't need to restart it.
The apps load the brand when they start. Quit and reopen them to see a change.

## The brand folder

The API reads it from **`~/.w4/brand`**, in the home folder of the user that runs the API.
To use another folder (Docker, a service account, a second server on the same machine),
set it in `.env`:

```bash
W4_BRAND_DIR=/srv/acme/brand
```

Every file is optional:

| File | What it is | Formats |
| --- | --- | --- |
| `brand.json` | Name, tagline, colours, and image URLs (below) | JSON |
| `logo.<ext>` | The logo on light themes: sidebar header, splash, welcome, onboarding, home | `svg`, `png`, `webp`, `jpg` |
| `logo-dark.<ext>` | The logo on the Dark theme. Without it, `logo` is used | `svg`, `png`, `webp`, `jpg` |
| `icon.<ext>` | The app icon (square): the Dock or taskbar, the Mac app in Finder, and the tile in the sign-in email ([The app icon](#the-app-icon)) | `png`, `jpg` (1024 × 1024 is best) |

Each image may be up to **512 KB**. The API puts images into its `/branding` response as
`data:` URLs, so keep them small. An SVG logo is usually a few KB.

### `brand.json`

| Key | Default | Used for |
| --- | --- | --- |
| `name` | `"W4"` | The product's name in every sentence: "Welcome to Acme.", "Sign out of Acme?", "Acme Passwords", "Open Acme as Maya", notifications, the tray, the window title, emails |
| `fullName` | `name` (W4: `"W4 Agentic Browser"`) | The macOS About panel |
| `tagline` | none (W4: its own) | The tooltip on the sidebar logo. `null` turns it off |
| `accent` | the theme's own | The accent on the light themes (New and Classic): buttons, links, focus rings, selected rows, your own message bubbles in New, and the sign-in email |
| `accentDark` | a lighter `accent` | The accent on the Dark theme |
| `logoUrl`, `logoDarkUrl`, `iconUrl` | none | Images by URL instead of files. A file in the folder takes priority over its URL |

Colours are `#rrggbb` or `#rgb`. The API ignores invalid values and logs a `[brand] …` warning.

### Images by URL

```json
{ "name": "Acme", "logoUrl": "https://cdn.acme.com/w4/logo.svg", "iconUrl": "https://cdn.acme.com/w4/icon.png" }
```

The API downloads the URL itself and passes the image to the apps the same way as a file.
The apps never load images from other servers: their Content Security Policy allows only
`data:` images, and a cached logo works offline too. The API keeps a downloaded image for
an hour. If a download fails, it tries again a minute later. The URL must be http(s) and
return one of the formats above, at most 512 KB.

## Choosing the colours

- Pick an `accent` dark enough for white text, because buttons and your own bubbles in New put
  white text on it. Aim for a contrast of 4.5:1 or more against white, for example `#0f766e`,
  `#1d4ed8` or `#9f1239`.
- Pick an `accentDark` that reads well on a near-black background, for example `#5eead4`
  or `#93c5fd`. If you leave it out, the apps mix `accent` 60 / 40 with white.
- The apps work out the rest themselves: the hover and pressed shades, the light tints for
  selected rows and chips, focus rings, and the logo colour. They mix the accent with each
  theme's own background, so the tints suit every theme
  (`apps/desktop/src/renderer/src/core/brand-css.ts`).
- Without a logo, the apps show the brand's initials ("Acme" → `AC`, "Blue Sky" → `BS`) on
  an accent-coloured tile, not the W4 mark.

## How it reaches the apps

```
~/.w4/brand/  ──read every 5 s──▶  API  GET /branding            (JSON, no sign-in, images as data: URLs)
                                        GET /branding/logo        (the raw images, for email)
                                        GET /branding/logo-dark
                                        GET /branding/icon
                                         │
               ┌─────────────────────────┴──────────────────────────┐
     Desktop and phone UI (renderer core/brand.ts)        Mac main process (main/brand.ts)
     cached in localStorage per server                    cached in userData/brand.json per server
     text, logo, accent colours, window title             tray, notifications, dialogs, About panel, app icon
```

- **Saved on each device.** Each app saves the last brand it got, together with the
  server's address, so the next launch shows the right brand before the network answers,
  and offline too. After a switch to another server (Settings or the welcome screen), the
  app shows W4 until the new server answers.
- **Updated on each launch.** The apps ask for the brand every time they start. `/branding`
  may be cached for 60 s, so a change shows up on the next launch.
- **The menu bar copy too.** When "Keep notifying me after I quit" is on, the menu bar copy
  asks for the brand as well, so its tray menu and notifications use the brand's name.
- **Older servers.** A server without `/branding` (404) is treated as W4.

## Sign-in email

The sign-in email and the magic-link page use the brand's `name` and `accent`. The tile in
their header shows `icon` (from `API_URL/branding/icon`) if there is one, and the brand's
initials otherwise. Mail clients don't show SVG or `data:` images, so the email never uses
`logo`. Give the brand a PNG `icon` if you want an image there, and make sure `API_URL` is a
public address.

The sender is `"<name> <hello@w4.local>"` unless you set `MAIL_FROM` in `.env`. Older dev
setups wrote `MAIL_FROM=W4 <hello@w4.local>` into `.env`. Delete that line, or run
`node scripts/setup-dev.mjs` again, to use the brand's name instead.

## The app icon

`icon.png` in the brand folder becomes the app's icon in three ways:

| Where | When | How |
| --- | --- | --- |
| **macOS**: the Dock and ⌘-Tab | while the app runs | From the server's brand. Replaced as soon as the app starts |
| **Linux and Windows**: every window, and so the taskbar and Alt-Tab | while the app runs | From the server's brand (`BrowserWindow.setIcon`) |
| **macOS**: the app in Finder, Launchpad, and the Dock before launch | when you install, `pnpm dev` or `pnpm preview` | `apps/desktop/scripts/brand-dev-electron.mjs` puts the icon from the brand folder **on this machine** into the development app bundle |

Without a brand icon, the app uses W4's (`apps/desktop/build/icon.png` and `icon.icns`).

The Finder icon comes from the build machine's brand folder (`W4_BRAND_DIR` from the
environment or `.env`, else `~/.w4/brand`), not from the server, because macOS reads it
before the app runs. To apply a new icon there, quit the app and run:

```bash
node apps/desktop/scripts/brand-dev-electron.mjs
```

It does nothing when the icon hasn't changed. When it has, it signs the bundle again (ad hoc,
as before), so the next launch may ask once to let the app use its keychain item. Choose
**Always Allow**.

Drawing tips:

- **macOS** draws Dock icons on a grid: the rounded body takes about 824 × 824 px of a
  1024 × 1024 canvas, with a transparent margin (see `apps/desktop/build/icon.png`). A
  full-bleed square looks bigger than the icons next to it.
- **Linux and Windows** show the image as it is, so a full-bleed square is fine there.
- The menu bar (tray) icon is a black template image and doesn't follow the brand (below).

## What the server can't change: the installed apps

Some names and icons are part of the installed app, and the operating system reads them
before W4 runs. Change these when you build the app, if you ship your own build:

| What | Where |
| --- | --- |
| Mac app name (menu bar, Finder, Dock tooltip) | `apps/desktop/package.json` → `build.productName`; for `pnpm dev`, `APP_NAME` in `apps/desktop/scripts/brand-dev-electron.mjs` |
| Mac bundle ID | `apps/desktop/package.json` → `build.appId` |
| App icon of a packaged build (electron-builder) | `apps/desktop/build/icon.icns` (Mac), `icon.png` (Linux; Windows converts it). Drawn by `scripts/make-icon.py`; replace them with your own |
| Mac camera, microphone and screen-sharing prompts | `apps/desktop/package.json` → `build.mac.extendInfo` |
| Menu bar (tray) icon | `apps/desktop/src/main/push/tray-icon.ts`: a 44 × 32 px template PNG, black on transparent |
| iPhone app name, prompts and icon | `apps/mobile/scripts/customize-ios.py` (`CFBundleDisplayName`, the `NS…UsageDescription` texts, `icon-ios.png`), then re-run it |
| Android app name | `apps/mobile/android/app/src/main/res/values/strings.xml` (`app_name`, `title_activity_main`) |
| Phone app ID and name | `apps/mobile/capacitor.config.ts` (`appId`, `appName`) |

While they run, packaged apps still take the server's `icon` ([The app icon](#the-app-icon)).

## What stays "W4" on purpose

These are parts of the platform's protocol, not the product's name. Changing them would
break agents, apps and links, so the brand doesn't touch them:

- the `w4://` link scheme (auth, invites, rooms) and `AUTH_REDIRECTS`
- the app runtime's `window.w4` API, its `{ name: "W4" }` MCP host info, and the user agent of embedded apps
- the Matrix event types and keys (`ai.w4.*`), the `X-W4-Signature` webhook header, `W4_*` environment variables and the `@w4/*` packages
- agents: the agent gateway's system prompt, the MCP server's instructions and the agent SDK's
  texts. The bundled agents are examples; agents built for another brand bring their own words.
- the developer docs (`docs/`, `sites/`)

## Checking a brand

```bash
# What the server sends
curl -s http://localhost:8787/branding | jq 'del(.logo, .logoDark, .icon)'
curl -sI http://localhost:8787/branding/icon        # 200 and image/png when icon.png is there

# Problems with the folder show up in the API's output
pnpm dev:api 2>&1 | grep '\[brand\]'
```

Then quit and reopen the desktop app. The sidebar logo, the window title, the Settings
texts and the accent colours should all show the brand. To go back to W4, empty or remove
the folder and reopen the app.

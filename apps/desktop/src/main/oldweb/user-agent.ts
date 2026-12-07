// What websites see W4 as: Chrome. Electron's own user agent names Electron and
// the app ("… Chrome/156.0.8078.109 Electron/45.5.0 …"), and some sites turn
// that away: Google's sign-in says "this browser or app may not be secure".
// Chrome itself sends the reduced form (major version only, a fixed OS token),
// so that's what we send too. Client hints already say "Chromium", as Brave
// and Arc do. W4's own UI keeps Electron's user agent: only website sessions
// use this (see webSession in tabs.ts).

/** The OS part of Chrome's reduced user agent: fixed per platform, whatever the OS version. */
const PLATFORM_TOKENS: Record<string, string> = {
  darwin: "Macintosh; Intel Mac OS X 10_15_7",
  win32: "Windows NT 10.0; Win64; x64",
  linux: "X11; Linux x86_64",
};

/** Chrome's user agent for the Chromium inside this Electron ("156.0.8078.109" → "Chrome/156.0.0.0"). */
export function chromeUserAgent(chromeVersion: string = process.versions.chrome ?? "", platform: string = process.platform): string {
  const major = /^\d+/.exec(chromeVersion)?.[0] ?? "0";
  const os = PLATFORM_TOKENS[platform] ?? PLATFORM_TOKENS.linux;
  return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

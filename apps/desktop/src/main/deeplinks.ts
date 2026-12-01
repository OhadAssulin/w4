// w4:// deep links: w4://auth?code=…, w4://invite/<token>, w4://room/<roomId>.
import type { DeepLink } from "../shared/ipc";

export function parseDeepLink(raw: string): DeepLink | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "w4:") return null;
  const segment = decodeURIComponent(url.pathname.replace(/^\/+/, "").split("/")[0] ?? "");
  switch (url.hostname) {
    case "auth": {
      const code = url.searchParams.get("code");
      return code && /^[\w.~-]{6,256}$/.test(code) ? { kind: "auth", code } : null;
    }
    case "invite":
      return /^[\w-]{6,128}$/.test(segment) ? { kind: "invite", token: segment } : null;
    case "room":
      // Room v12 ids have no ":server" part.
      return /^![\w\-.~]+(:[^\s/]+)?$/.test(segment) ? { kind: "room", roomId: segment } : null;
    default:
      return null;
  }
}

export function findDeepLinkArg(argv: string[]): string | undefined {
  return argv.find((a) => a.startsWith("w4://"));
}

// What W4 runs on (DesktopConfig.platform): a computer ("darwin", "win32",
// "linux") or a phone ("ios", "android"; the same UI in a native shell).

export const isPhonePlatform = (platform: string): boolean => platform === "ios" || platform === "android";

/** Your device, as the other ones name it ("Continue from your iPhone"). */
const PLACES: Record<string, string> = { darwin: "your Mac", ios: "your iPhone", android: "your Android phone", win32: "your PC", linux: "your computer" };
export const deviceLabel = (platform: string): string => PLACES[platform] ?? "your other device";

/** The name this device signs in with (your list of devices and sessions); `app` is the brand's name. */
export function deviceDisplayName(platform: string, app = "W4"): string {
  if (platform === "ios") return `${app} for iPhone`;
  if (platform === "android") return `${app} for Android`;
  const os = { darwin: "macOS", win32: "Windows", linux: "Linux" }[platform] ?? platform;
  return `${app} Desktop (${os})`;
}

// What W4 runs on (DesktopConfig.platform): a computer ("darwin", "win32",
// "linux") or a phone ("ios", "android"; the same UI in a native shell).

export const isPhonePlatform = (platform: string): boolean => platform === "ios" || platform === "android";

/** Your device, as the other ones name it ("Continue from your iPhone"). */
const PLACES: Record<string, string> = { darwin: "your Mac", ios: "your iPhone", android: "your Android phone", win32: "your PC", linux: "your computer" };
export const deviceLabel = (platform: string): string => PLACES[platform] ?? "your other device";

/** The name this device signs in with (your list of devices and sessions). */
export function deviceDisplayName(platform: string): string {
  if (platform === "ios") return "W4 for iPhone";
  if (platform === "android") return "W4 for Android";
  const os = { darwin: "macOS", win32: "Windows", linux: "Linux" }[platform] ?? platform;
  return `W4 Desktop (${os})`;
}

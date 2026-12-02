// Camera, microphone and screen sharing for calls. Only the Web4 UI itself may
// use them: MCP App frames (w4app://) share this session and are always refused,
// and Old Web tabs live in their own session (oldweb/tabs.ts).
import { app, desktopCapturer, session } from "electron";
import { isRendererUrl } from "./config";

const UI_PERMISSIONS = new Set(["clipboard-sanitized-write", "notifications"]);
const CALL_PERMISSIONS = new Set(["media", "display-capture", "speaker-selection"]);

/**
 * Harness runs get Chromium's fake camera/microphone and no prompts:
 * W4_FAKE_MEDIA=1, or Chromium options such as W4_FAKE_MEDIA="device-count=2" (two cameras).
 */
export function useFakeMediaIfAsked(): void {
  const fake = process.env.W4_FAKE_MEDIA;
  if (!fake) return;
  if (fake === "1") app.commandLine.appendSwitch("use-fake-device-for-media-stream");
  else app.commandLine.appendSwitch("use-fake-device-for-media-stream", fake);
  app.commandLine.appendSwitch("use-fake-ui-for-media-stream");
}

export function installMediaPermissions(harness: boolean): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, cb, details) => {
    if (UI_PERMISSIONS.has(permission)) return cb(true);
    cb(CALL_PERMISSIONS.has(permission) && isRendererUrl(details.requestingUrl ?? ""));
  });
  ses.setPermissionCheckHandler((_wc, permission, _origin, details) => {
    if (!CALL_PERMISSIONS.has(permission)) return true;
    return isRendererUrl(details.requestingUrl ?? "");
  });
  // Screen sharing: macOS shows its own picker; the harness takes the first screen.
  ses.setDisplayMediaRequestHandler(
    (request, cb) => {
      if (!isRendererUrl(request.frame?.url ?? "")) return cb({});
      void desktopCapturer
        .getSources({ types: ["screen", "window"] })
        .then(([first]) => cb(first ? { video: first } : {}))
        .catch(() => cb({}));
    },
    { useSystemPicker: !harness },
  );
}

// W4 Passwords in a phone's website tabs: @w4/vault/dom's runAutofill, built on
// its own (dist/autofill.js) and injected into every frame by the WebTabs plugin.
//  - iPhone: in W4's own WKContentWorld (the page can't see it), talking to the
//    plugin's "w4autofill" message handler; W4 answers through window.__w4autofill.
//  - Android: through the "w4autofill" object of addWebMessageListener (the page
//    can see it: what it says is only a hint, and the plugin takes the frame's
//    origin from Android, not from the message).
import { runAutofill, type PageMessage, type W4Message } from "@w4/vault/dom";

interface AndroidPort {
  postMessage(data: string): void;
  onmessage: ((e: { data: string }) => void) | null;
}
declare global {
  interface Window {
    w4autofill?: AndroidPort;
    __w4autofill?: (kind: W4Message, payload: unknown) => void;
    webkit?: { messageHandlers?: { w4autofill?: { postMessage(m: unknown): void } } };
  }
}

(() => {
  // One frame, one id: the plugin answers to the frame that spoke.
  // (randomUUID needs a secure context; plain-http sites don't give one.)
  const frame = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const ios = window.webkit?.messageHandlers?.w4autofill;
  const android = window.w4autofill;
  if (!ios && !android) return;
  const send = (kind: PageMessage, payload?: unknown) => {
    const msg = { frame, kind, payload: payload ?? null };
    if (ios) ios.postMessage(msg);
    else android?.postMessage(JSON.stringify(msg));
  };
  runAutofill({
    send,
    onMessage(cb) {
      // A fill names the site W4 means it for: this frame must still be on it.
      const take = (kind: W4Message, payload: unknown) => {
        if (kind === "fill" && (payload as { origin?: unknown } | null)?.origin !== location.origin) return;
        cb(kind, payload);
      };
      if (ios) window.__w4autofill = take;
      else if (android)
        android.onmessage = (e) => {
          const { kind, payload } = JSON.parse(e.data) as { kind: W4Message; payload: unknown };
          take(kind, payload);
        };
    },
  });
})();

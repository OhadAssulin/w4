import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import { RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { registerAppDocument } from "@/core/apps/app-document";
import { AppHost, HOST_STYLES } from "@/core/apps/app-host";
import { bridge } from "@/core/config";
import { isPhonePlatform } from "../../../../shared/platform";
import { sendText } from "@/core/matrix/messages";
import { openInPopup } from "@/core/web-popups";
import { openConversationLink } from "@/core/conversation-links";
import type { AppItem, AppState, MemberSummary } from "@/core/types";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

interface Props {
  roomId: string;
  item: AppItem;
  state: AppState | undefined;
  members: MemberSummary[];
  displayMode: "inline" | "fullscreen";
  /** In the conversation: as tall as the app says it is (within limits), not the panel's full height. */
  fitContent?: boolean;
}

/** An inline app's height: what it reports, kept between these. */
const PHONE = isPhonePlatform(bridge.config.platform);

export const INLINE_HEIGHT = { min: 140, max: 620, initial: 360 };

function buildContext(p: Props, size: { width: number; height: number }): McpUiHostContext {
  const s = useSession.getState();
  const me = { userId: s.userId ?? "", displayName: s.displayName || "You" };
  return {
    theme: "light",
    styles: HOST_STYLES,
    displayMode: p.displayMode,
    availableDisplayModes: ["inline", "fullscreen"],
    containerDimensions: { width: Math.round(size.width), height: Math.round(size.height) },
    locale: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // On a phone: touch, no hover (apps can size their targets for a finger).
    platform: PHONE ? "mobile" : "desktop",
    userAgent: `W4 ${PHONE ? bridge.config.platform : "Desktop"} ${bridge.config.appVersion}`,
    deviceCapabilities: { hover: !PHONE, touch: PHONE },
    w4: {
      me,
      participants: [me, ...p.members.filter((m) => m.membership === "join").map((m) => ({ userId: m.userId, displayName: m.name, isAgent: m.isAgent }))],
      roomId: p.roomId,
      appEventId: p.item.id,
    },
  };
}

/** Tracks the panel size and tells the app (containerDimensions). */
function useFrameSize(box: React.RefObject<HTMLDivElement | null>, size: React.RefObject<{ width: number; height: number }>, host: React.RefObject<AppHost | null>) {
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      // A hidden tab measures 0×0; the app keeps the last real size.
      if (!entry || !entry.contentRect.width || !entry.contentRect.height) return;
      size.current = { width: entry.contentRect.width, height: entry.contentRect.height };
      host.current?.updateContext({ containerDimensions: { width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) } });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, size, host]);
}

/** The panel header's "Run again" button reloads the app through a window event. */
function useReloadSignal(appEventId: string, reload: () => void) {
  const ref = useRef(reload);
  ref.current = reload;
  useEffect(() => {
    const onReload = (e: Event) => (e as CustomEvent<string>).detail === appEventId && ref.current();
    window.addEventListener("w4:reload-app", onReload);
    return () => window.removeEventListener("w4:reload-app", onReload);
  }, [appEventId]);
}

export function AppFrame(props: Props) {
  const { roomId, item, state, displayMode, members } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const host = useRef<AppHost | null>(null);
  const size = useRef({ width: 700, height: 700 });
  const latest = useRef(props);
  latest.current = props;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [nonce, setNonce] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [height, setHeight] = useState(INLINE_HEIGHT.initial);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setStatus("loading");
    const current = latest.current.item;
    const h = new AppHost({
      roomId,
      appEventId: current.id,
      card: current.card,
      agent: current.senderId,
      context: () => buildContext(latest.current, size.current),
      // A conversation's link opens it (w4.openConversation); a website is like a new
      // window: in a popup first, over the app (a tab from there, if you like).
      onOpenLink: (url) => {
        if (!openConversationLink(url) && /^https?:\/\//i.test(url)) openInPopup(url);
      },
      onMessage: (text) => sendText(roomId, text),
      onError: (m) => useUi.getState().toast(m, "error"),
      onSize: (h) => setHeight(Math.min(INLINE_HEIGHT.max, Math.max(INLINE_HEIGHT.min, Math.ceil(h)))),
    });
    host.current = h;
    void (async () => {
      try {
        url = await registerAppDocument(current.id, current.card, current.revision?.editId);
        if (cancelled || !frame.current) return;
        await h.attach(frame.current, url);
        h.pushState(latest.current.state);
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message);
          setStatus("error");
        }
      }
    })();
    return () => {
      cancelled = true;
      host.current = null;
      void h.dispose();
      if (url) bridge.apps.release(url);
    };
    // A new version of the app (its agent changed it): a new frame with the new HTML, then the current state.
  }, [roomId, item.id, item.revision?.editId, nonce]);

  useEffect(() => host.current?.pushState(state), [state]);

  useEffect(() => {
    host.current?.updateContext({ displayMode });
  }, [displayMode]);

  const memberKey = members.map((m) => `${m.userId}:${m.membership}`).join(",");
  useEffect(() => {
    host.current?.updateContext(buildContext(latest.current, size.current));
  }, [memberKey]);

  useFrameSize(box, size, host);
  useReloadSignal(item.id, () => setNonce((n) => n + 1));

  return (
    <div ref={box} className={`relative bg-panel ${props.fitContent ? "shrink-0" : "min-h-0 flex-1"}`} style={props.fitContent ? { height } : undefined}>
      <iframe
        key={`${nonce}:${item.revision?.editId ?? ""}`}
        ref={frame}
        title={item.card.title}
        name={`w4app:${item.card.title}`}
        sandbox="allow-scripts allow-forms"
        allow=""
        referrerPolicy="no-referrer"
        onLoad={() => status !== "error" && setStatus("ready")}
        className={`h-full w-px min-w-full border-0 transition-opacity duration-200 ${status === "ready" ? "opacity-100" : "opacity-0"}`}
      />
      {status === "loading" && (
        <div className="absolute inset-0 space-y-4 p-6" aria-label="Loading app">
          <div className="skeleton h-28 rounded-[12px]" />
          <div className="skeleton h-5 w-48" />
          <div className="skeleton h-40 rounded-[12px]" />
        </div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-[15px] font-medium text-ink">This app couldn't open</p>
          <p className="max-w-[320px] text-[13px] text-muted">{error ?? "Something went wrong while loading it."}</p>
          <Button size="sm" icon={<RotateCw size={14} />} onClick={() => setNonce((n) => n + 1)}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}

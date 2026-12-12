// A website's own window (where other browsers open a new window: window.open with
// a size, a shift-click), over W4: a card covering most of the window, the page in
// it (a native view the main process draws where the card's page area is). Its
// bar: back, forward, reload; the address; open as a tab; open as a tab in full
// screen; close. The pages under it step aside for their snapshots (it's an
// overlay, core/page-cover); what W4 draws over it (the palette, a dialog) hides
// its page the same way, for its own snapshot.
import { ChevronLeft, ChevronRight, Columns2, Maximize2, RotateCw, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { WebPopup as Popup } from "../../../../shared/popups";
import { IconButton } from "@/components/common/Button";
import { bridge } from "@/core/config";
import { hostOf } from "@/core/layout/layout-names";
import { closePopup, popupToTab, useWebPopup } from "@/core/web-popups";
import { splitAddress } from "@/core/address-parts";
import { useUi } from "@/stores/ui";

function BarButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton label={label} disabled={disabled} onClick={onClick} className="h-9 w-9 disabled:text-faint disabled:hover:bg-transparent">
      {children}
    </IconButton>
  );
}

function Address({ url, loading }: { url: string; loading: boolean }) {
  const { lead, host, rest } = splitAddress(url);
  return (
    <div title={url} className="relative mx-1.5 flex h-[34px] min-w-0 flex-1 items-center overflow-hidden rounded-[8px] bg-panel px-3 text-[13.5px]">
      <span className="truncate select-text" data-popup-address="">
        <span className="text-muted">{lead}</span>
        <span className="text-ink">{host}</span>
        <span className="text-muted">{rest}</span>
      </span>
      {loading && (
        <span className="absolute right-0 bottom-0 left-0 h-[2px] overflow-hidden" aria-hidden="true">
          <span className="block h-full w-full animate-pulse bg-accent-bar/50" />
        </span>
      )}
    </div>
  );
}

function PopupBar({ popup }: { popup: Popup }) {
  const nav = (cmd: "back" | "forward" | "reload" | "stop") => bridge.popups?.command(cmd);
  return (
    <div className="flex h-[54px] shrink-0 items-center gap-0.5 border-b border-line-soft bg-header px-2.5">
      <BarButton label="Back" disabled={!popup.canGoBack} onClick={() => nav("back")}>
        <ChevronLeft size={19} strokeWidth={1.7} />
      </BarButton>
      <BarButton label="Forward" disabled={!popup.canGoForward} onClick={() => nav("forward")}>
        <ChevronRight size={19} strokeWidth={1.7} />
      </BarButton>
      {popup.loading ? (
        <BarButton label="Stop" onClick={() => nav("stop")}>
          <X size={18} strokeWidth={1.7} />
        </BarButton>
      ) : (
        <BarButton label="Reload" onClick={() => nav("reload")}>
          <RotateCw size={16} strokeWidth={1.7} />
        </BarButton>
      )}
      <Address url={popup.url} loading={popup.loading} />
      <BarButton label="Open as a tab" onClick={() => popupToTab(popup.id, false)}>
        <Columns2 size={18} strokeWidth={1.6} />
      </BarButton>
      <BarButton label="Open as a tab in full screen" onClick={() => popupToTab(popup.id, true)}>
        <Maximize2 size={17} strokeWidth={1.7} />
      </BarButton>
      <BarButton label="Close" onClick={() => closePopup(popup.id)}>
        <X size={19} strokeWidth={1.7} />
      </BarButton>
    </div>
  );
}

/**
 * Tells the main process where the popup's page goes while `shown`; otherwise (W4 is
 * drawn over it) the page hides and its snapshot, returned here, takes its place.
 */
function usePopupPage(ref: RefObject<HTMLElement | null>, shown: boolean): string | null {
  const [shot, setShot] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    const popups = bridge.popups;
    if (!el || !popups) return;
    if (!shown) {
      let live = true;
      void popups
        .snapshot()
        .catch(() => null)
        .then((url) => {
          if (!live) return;
          setShot(url);
          popups.setBounds(null);
        });
      return () => {
        live = false;
      };
    }
    let frame = 0;
    const send = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        popups.setBounds(r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null);
      });
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("resize", send);
    // The live page is back: its snapshot goes once it's drawn.
    const clear = setTimeout(() => setShot(null), 150);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(clear);
      ro.disconnect();
      window.removeEventListener("resize", send);
    };
  }, [ref, shown]);
  // Closed, or made a tab: no page here any more.
  useEffect(() => () => bridge.popups?.setBounds(null), []);
  return shot;
}

function PopupCard({ popup }: { popup: Popup }) {
  const page = useRef<HTMLDivElement>(null);
  // The card pops in first (a native page can't scale with it); then the page shows.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    // (Should its animationend never come.)
    const t = setTimeout(() => setSettled(true), 400);
    return () => clearTimeout(t);
  }, []);
  const over = useUi((s) => s.paletteOpen || s.launcherOpen || s.switcherOpen || s.modal !== null);
  const shot = usePopupPage(page, settled && !over);
  // ⌘W with W4 focused (its bar clicked) closes the popup, not the tab under it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "w") return;
      e.preventDefault();
      e.stopPropagation();
      closePopup(popup.id);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [popup.id]);
  return (
    <div className="fixed inset-0 z-[45] bg-scrim/10" data-web-popup="">
      <div
        role="dialog"
        aria-label={popup.title || hostOf(popup.url) || "Website window"}
        onAnimationEnd={() => setSettled(true)}
        className="animate-pop absolute top-3 right-[max(24px,9vw)] bottom-3 left-[max(24px,9vw)] flex flex-col overflow-hidden rounded-[12px] border border-line bg-surface shadow-[0_28px_70px_-24px_rgba(18,26,36,0.42),0_2px_10px_rgba(18,26,36,0.08)]"
      >
        <PopupBar popup={popup} />
        <div ref={page} className="relative min-h-0 flex-1 bg-white">
          {shot && <img src={shot} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 h-full w-full object-cover object-left-top select-none" />}
        </div>
      </div>
    </div>
  );
}

/** The popup showing, if a website opened one (desktop: phones' web views open their own windows). */
export function WebPopup() {
  const popup = useWebPopup((s) => s.popup);
  if (!popup || !bridge.popups) return null;
  return createPortal(<PopupCard popup={popup} />, document.body);
}

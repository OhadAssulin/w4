// Something is drawn over the page (a modal, a menu, a popover, the palette):
// native web pages (website areas) step aside, since they'd cover it otherwise.
import { useEffect, useState } from "react";
import { useUi } from "@/stores/ui";

/** Overlays render into <body> beside #root; the undocked sidebar lives there too but the page moves aside for it. */
function portalOpen(): boolean {
  return [...document.body.children].some(
    // (A tooltip counts too: one beside a narrow sidebar's icon lies over a website.)
    (el) => el.id !== "root" && el.tagName !== "SCRIPT" && el.getAttribute("aria-label") !== "Sidebar (undocked)" && el.getClientRects().length > 0,
  );
}

export function useOverlayOpen(): boolean {
  const ui = useUi((s) => s.paletteOpen || s.launcherOpen || s.switcherOpen || s.modal !== null);
  const [portal, setPortal] = useState(portalOpen);
  useEffect(() => {
    const check = () => setPortal(portalOpen());
    const mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true });
    check();
    return () => mo.disconnect();
  }, []);
  return ui || portal;
}

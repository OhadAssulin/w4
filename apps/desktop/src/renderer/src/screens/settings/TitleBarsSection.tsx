// Settings → Appearance: the title bars and websites' address bar, shown or
// hidden, each for every conversation or every website (on this device). Your
// shortcuts do the same from anywhere.
import { Toggle } from "@/components/common/Fields";
import { mac, useShortcutKeys } from "@/core/shortcuts";
import { useUi } from "@/stores/ui";
import { chordLabel, type ShortcutId } from "../../../../shared/shortcuts";
import { Card, Row, Section } from "./parts";

function useKey(id: ShortcutId): string | null {
  const chord = useShortcutKeys((s) => s.bindings[id]);
  return chord ? chordLabel(chord, mac) : null;
}

/** A phone keeps its title bars: only websites' address bar, shown or hidden. */
export function AddressBarSection() {
  const addressBar = useUi((s) => s.addressBar);
  return (
    <Section title="Websites" description="Press and hold a website's title bar to show or hide its address bar from there.">
      <Card>
        <Row label="Websites' address bar" description="Back, forward and the address, on every website and in conversations' website areas.">
          <Toggle label="Show websites' address bar" checked={addressBar} onChange={(on) => useUi.getState().setAddressBar(on)} />
        </Row>
      </Card>
    </Section>
  );
}

export function TitleBarsSection() {
  const titleBar = useUi((s) => s.titleBar);
  const siteTitleBar = useUi((s) => s.siteTitleBar);
  const addressBar = useUi((s) => s.addressBar);
  const ui = useUi.getState();
  const title = useKey("toggle-title-bar");
  const address = useKey("toggle-address-bar");
  const keys = [title && `${title} shows or hides the title bar you're looking at`, address && `${address} the address bar`].filter(Boolean).join(", ");
  return (
    <Section
      title="Title bars"
      description={
        <>
          Hidden, a title bar slides down when you point at the top. {keys && `${keys}. `}
          <button type="button" onClick={() => ui.go({ type: "settings", tab: "shortcuts" })} className="font-medium text-accent hover:underline">
            Change the shortcuts
          </button>
        </>
      }
    >
      <Card>
        <Row label="Conversations' title bar" description="In every conversation: its name and members, pin, full screen, calls.">
          <Toggle label="Show conversations' title bar" checked={titleBar === "docked"} onChange={(on) => ui.setTitleBar(on ? "docked" : "undocked")} />
        </Row>
        <Row label="Websites' title bar" description="On every website: its name, who sees it, pin and full screen.">
          <Toggle label="Show websites' title bar" checked={siteTitleBar === "docked"} onChange={(on) => ui.setSiteTitleBar(on ? "docked" : "undocked")} />
        </Row>
        <Row label="Websites' address bar" description="Back, forward and the address, on every website and in conversations' website areas.">
          <Toggle label="Show websites' address bar" checked={addressBar} onChange={(on) => ui.setAddressBar(on)} />
        </Row>
      </Card>
    </Section>
  );
}

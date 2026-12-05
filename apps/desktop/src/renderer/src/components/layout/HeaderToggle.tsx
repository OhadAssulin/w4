// While editing a layout: whether an area shows its header (a topic's or app's name,
// a website's address bar), for everyone. The conversation has none to show.
import { setAreaHeader, showsHeader, type LayoutArea } from "@w4/events";
import { PanelTop, PanelTopDashed } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { updateDraft } from "@/stores/layout-edit";

export function HeaderToggle({ roomId, area, title, size = 14 }: { roomId: string; area: LayoutArea; title: string; size?: number }) {
  if (area.kind === "chat" && !area.ref) return null;
  const on = showsHeader(area);
  return (
    <IconButton
      label={on ? `Hide the header of ${title}` : `Show the header of ${title}`}
      aria-pressed={!on}
      active={!on}
      onClick={() => updateDraft(roomId, (l) => setAreaHeader(l, area.id, !on))}
    >
      {on ? <PanelTop size={size} /> : <PanelTopDashed size={size} />}
    </IconButton>
  );
}

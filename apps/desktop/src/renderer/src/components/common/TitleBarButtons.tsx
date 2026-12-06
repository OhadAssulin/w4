// The buttons a conversation's and a website's title bars share: pin it, full screen.
import { Maximize2, Minimize2, Pin } from "lucide-react";
import { enterFullScreen, exitFullScreen } from "@/core/fullscreen";
import { useUi } from "@/stores/ui";
import { IconButton } from "./Button";

export function PinButton({ pinned, label, onToggle }: { pinned: boolean; label: string; onToggle: () => void }) {
  return (
    <IconButton label={label} active={pinned} onClick={onToggle} className="no-drag h-9 w-9">
      <Pin size={19} strokeWidth={1.6} className={pinned ? "fill-current" : ""} />
    </IconButton>
  );
}

/** The window, without W4's sidebar (Esc leaves). */
export function FullScreenButton() {
  const immersive = useUi((s) => s.immersive);
  return (
    <IconButton label={immersive ? "Leave full screen (Esc)" : "Full screen (Esc to leave)"} active={immersive} onClick={immersive ? exitFullScreen : enterFullScreen} className="no-drag h-9 w-9">
      {immersive ? <Minimize2 size={18} strokeWidth={1.7} /> : <Maximize2 size={18} strokeWidth={1.7} />}
    </IconButton>
  );
}

import { ChevronLeft } from "lucide-react";
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";

/** On phones: back to the conversation list. Renders nothing on desktop. */
export function BackButton() {
  const phone = usePhone();
  if (!phone) return null;
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() => useUi.getState().go({ type: "home" })}
      className="no-drag -ml-3 flex h-10 w-9 shrink-0 items-center justify-center rounded-[8px] text-accent hover:bg-black/[0.04]"
    >
      <ChevronLeft size={24} strokeWidth={2} />
    </button>
  );
}

// The phone's tab switcher button, like a mobile browser's: a square with how many
// tabs are open in it. On the list and in what you open from it (renders nothing on desktop).
import { usePhone } from "@/hooks/usePhone";
import { useUi } from "@/stores/ui";
import { useOpenTabs } from "./use-open-tabs";

function Count() {
  const count = useOpenTabs().length;
  return (
    <button
      type="button"
      aria-label={`Open tabs (${count})`}
      title="Open tabs"
      data-tabs-button=""
      onClick={() => useUi.getState().set({ switcherOpen: true })}
      className="no-drag flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-ink-2 active:bg-hover"
    >
      <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-[6px] border-[1.8px] border-current px-[3px] text-[11.5px] leading-none font-semibold tabular-nums">
        {count > 99 ? "99+" : count}
      </span>
    </button>
  );
}

export function TabsButton() {
  const phone = usePhone();
  return phone ? <Count /> : null;
}

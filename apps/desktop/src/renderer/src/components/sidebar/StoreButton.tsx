import { ShoppingBag, Store } from "lucide-react";
import { useUi } from "@/stores/ui";

/** The Agent Store, as an icon (its name is in the tooltip). */
export function StoreButton({ modern }: { modern: boolean }) {
  const active = useUi((s) => s.view.type === "store");
  const Icon = modern ? Store : ShoppingBag;
  return (
    <button
      type="button"
      aria-label="Agent Store"
      title="Agent Store"
      aria-current={active ? "page" : undefined}
      onClick={() => useUi.getState().go({ type: "store" })}
      className={`flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition-colors ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
    >
      <Icon size={20} strokeWidth={1.5} />
    </button>
  );
}

import { ShoppingBag, Store } from "lucide-react";
import { useUi } from "@/stores/ui";
import { NavIconButton } from "./NavIconButton";

/** The Agent Store, as an icon (its name is in the tooltip). */
export function StoreButton({ modern }: { modern: boolean }) {
  const active = useUi((s) => s.view.type === "store");
  const Icon = modern ? Store : ShoppingBag;
  return (
    <NavIconButton label="Agent Store" title="Agent Store" active={active} onClick={() => useUi.getState().go({ type: "store" })}>
      <Icon size={20} strokeWidth={1.5} />
    </NavIconButton>
  );
}

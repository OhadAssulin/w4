import { newTab } from "./oldweb/oldweb-store";
import { Earth, MessageCirclePlus, ShoppingBag, Sparkles } from "lucide-react";
import { LogoMark } from "@/components/common/Logo";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { openGoToAgent, useGoToAgent } from "@/core/go-to-agent";
import { myNameForMxid } from "@/core/agents";
import { useBrand } from "@/core/brand";

export function Home() {
  const name = useSession((s) => s.displayName);
  const { name: brand } = useBrand();
  const { set, go } = useUi.getState();
  const agent = useGoToAgent();
  const actions = [
    { icon: <MessageCirclePlus size={18} />, label: "New conversation", hint: "⌘N", run: () => set({ modal: { type: "new-conversation" } }) },
    { icon: <Sparkles size={18} />, label: agent ? `Ask ${myNameForMxid(agent.mxid, agent.name)}` : "Pick a go-to agent", hint: "", run: () => void openGoToAgent() },
    { icon: <Earth size={18} />, label: "Open a website", hint: "", run: () => newTab() },
    { icon: <ShoppingBag size={18} />, label: "Browse the Agent Store", hint: "", run: () => go({ type: "store" }) },
  ];
  return (
    <div className="drag flex h-full flex-col items-center justify-center bg-bg px-8">
      <div className="no-drag animate-fade-up w-full max-w-[420px] text-center">
        <div className="flex justify-center">
          <LogoMark size={40} />
        </div>
        <h1 className="mt-6 text-[28px] font-semibold tracking-[-0.03em] text-ink">
          {name ? `Welcome back, ${name.split(" ")[0]}.` : `Welcome to ${brand}.`}
        </h1>
        <p className="mt-2 font-serif text-[19px] text-accent-soft italic">Your people. Your agents. One place.</p>
        <div className="mt-8 grid gap-2 text-left">
          {actions.map((a) => (
            <button key={a.label} type="button" onClick={a.run} className="flex h-12 items-center gap-3 rounded-[10px] border border-line bg-surface px-4 text-[15px] text-ink transition-colors hover:border-lavender-card-line hover:bg-lavender-card">
              <span className="text-accent-icon">{a.icon}</span>
              <span className="flex-1">{a.label}</span>
              {a.hint && <kbd className="font-sans text-[12px] text-faint">{a.hint}</kbd>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

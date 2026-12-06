import { BookUser } from "lucide-react";
import { useSocial } from "@/stores/social";
import { useUi } from "@/stores/ui";

/** Your contacts (People): add people, answer requests, manage them. Next to the Agent Store. */
export function PeopleButton() {
  const active = useUi((s) => s.view.type === "people");
  const waiting = useSocial((s) => s.incoming.length);
  return (
    <button
      type="button"
      aria-label={waiting ? `People: ${waiting} waiting for you` : "People"}
      title={waiting ? `People: ${waiting} friend request${waiting === 1 ? "" : "s"}` : "People: add and manage your contacts"}
      aria-current={active ? "page" : undefined}
      onClick={() => useUi.getState().go({ type: "people" })}
      className={`relative flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[10px] text-ink-2 transition-colors ${active ? "bg-lavender-row" : "hover:bg-hover"}`}
    >
      <BookUser size={20} strokeWidth={1.5} />
      {waiting > 0 && (
        <span className="absolute top-1 right-1 min-w-[16px] rounded-full bg-cta px-1 text-center text-[10px] leading-[16px] font-semibold text-surface">{waiting > 9 ? "9+" : waiting}</span>
      )}
    </button>
  );
}

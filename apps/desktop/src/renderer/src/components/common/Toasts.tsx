import { useUi } from "@/stores/ui";

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismiss(t.id)}
          className={`no-drag animate-fade-up pointer-events-auto rounded-full px-4 py-2 text-[14px] shadow-[0_10px_28px_-12px_rgba(23,19,31,0.5)] ${
            t.tone === "error" ? "bg-danger text-white" : "bg-dark text-white"
          }`}
        >
          {t.text}
        </button>
      ))}
    </div>
  );
}

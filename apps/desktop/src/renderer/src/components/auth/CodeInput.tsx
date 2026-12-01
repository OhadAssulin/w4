import { useRef } from "react";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onComplete: (code: string) => void;
  disabled?: boolean;
  error?: boolean;
}

/** Six digit boxes with auto-advance, backspace navigation and paste support. */
export function CodeInput({ value, onChange, onComplete, disabled, error }: Props) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete(clean);
    refs.current[Math.min(clean.length, 5)]?.focus();
  };

  return (
    <div className="flex gap-2.5" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          maxLength={1}
          autoFocus={i === 0}
          onFocus={(e) => e.target.select()}
          onPaste={(e) => {
            e.preventDefault();
            commit(e.clipboardData.getData("text"));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !d && i > 0) {
              e.preventDefault();
              onChange(value.slice(0, i - 1));
              refs.current[i - 1]?.focus();
            }
            if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowRight" && i < 5) refs.current[i + 1]?.focus();
          }}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            if (!typed) {
              onChange(value.slice(0, i) + value.slice(i + 1));
              return;
            }
            commit((value.slice(0, i) + typed + value.slice(i + 1)).slice(0, 6));
          }}
          className={`h-14 w-12 rounded-[10px] border bg-surface text-center text-[24px] font-semibold text-ink outline-none transition-all focus:border-lavender-card-line focus:shadow-[var(--w4-focus)] disabled:opacity-60 ${
            error ? "border-danger/60" : "border-line"
          }`}
        />
      ))}
    </div>
  );
}

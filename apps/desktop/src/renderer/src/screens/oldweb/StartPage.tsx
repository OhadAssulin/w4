import { ArrowRight, Lock } from "lucide-react";
import { useState } from "react";
import { goTo as go } from "./oldweb-store";

const SUGGESTIONS = ["wikipedia.org", "news.ycombinator.com", "github.com", "developer.mozilla.org"];

/** Shown when no website is open (or after "+ New tab"). Pure DOM, no WebContentsView. */
export function StartPage() {
  const [value, setValue] = useState("");
  return (
    <div className="animate-fade-up flex h-full flex-col items-center justify-center bg-[#fbfaf7] px-8 pb-[10vh]">
      <p className="micro text-[10px] tracking-[0.24em] text-[#a097ad]">Old Web</p>
      <h2 className="mt-4 font-serif text-[54px] leading-[60px] font-normal tracking-[-0.02em] text-ink">Where to?</h2>
      <p className="mt-3 max-w-[440px] text-center text-[14px] leading-[22px] text-muted">
        Real websites, right next to your conversations. Share anything you find with a tap.
      </p>
      <form
        className="mt-8 flex w-full max-w-[560px] items-center gap-2 rounded-[12px] border border-[#e9dff0] bg-surface p-1.5 pl-4 shadow-[0_12px_30px_-22px_rgba(80,55,110,0.45)] focus-within:border-lavender-card-line"
        onSubmit={(e) => {
          e.preventDefault();
          go(value);
        }}
      >
        <input
          autoFocus
          value={value}
          spellCheck={false}
          aria-label="Search or type a website address"
          placeholder="Search or type a website address"
          onChange={(e) => setValue(e.target.value)}
          className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-faint"
        />
        <button
          type="submit"
          aria-label="Open"
          disabled={!value.trim()}
          className="flex h-10 w-10 items-center justify-center rounded-[9px] bg-accent text-white transition-colors hover:bg-accent-strong disabled:bg-send"
        >
          <ArrowRight size={17} />
        </button>
      </form>
      <div className="mt-5 flex flex-wrap justify-center gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => go(s)}
            className="h-8 rounded-[6px] border border-chip-line bg-surface px-[10px] text-[13px] text-chip-ink transition-colors hover:border-lavender-card-line hover:bg-lavender-card"
          >
            {s}
          </button>
        ))}
      </div>
      <p className="mt-10 flex items-center gap-1.5 text-[12px] text-faint">
        <Lock size={12} /> Websites run in their own private session and never see your conversations.
      </p>
    </div>
  );
}

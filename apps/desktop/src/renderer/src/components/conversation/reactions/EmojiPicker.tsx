import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EMOJI_CATEGORIES, searchEmoji, type EmojiEntry } from "./emoji-data";

function Grid({ emojis, mine, onPick }: { emojis: EmojiEntry[]; mine: string | null; onPick: (key: string) => void }) {
  return (
    <div className="grid grid-cols-8 gap-0.5">
      {emojis.map((e) => (
        <button
          key={e.char}
          type="button"
          title={e.keywords.split(" ")[0]}
          aria-label={`React ${e.char}`}
          onClick={() => onPick(e.char)}
          className={`flex h-9 items-center justify-center rounded-[8px] text-[22px] leading-none hover:bg-hover ${mine === e.char ? "bg-accent/15" : ""}`}
        >
          {e.char}
        </button>
      ))}
    </div>
  );
}

/** Any emoji, searchable by keyword. */
export function EmojiPicker({ mine, onPick, autoFocus = true }: { mine: string | null; onPick: (key: string) => void; autoFocus?: boolean }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchEmoji(query), [query]);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  return (
    <div className="flex h-[360px] w-[min(330px,calc(100vw-24px))] flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-[0_18px_44px_-16px_rgba(18,26,36,0.4)]">
      <label className="m-2 flex h-9 shrink-0 items-center gap-2 rounded-[9px] bg-hover px-2.5 text-muted">
        <Search size={15} />
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search emoji"
          aria-label="Search emoji"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-faint"
        />
      </label>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {query.trim() ? (
          results.length ? (
            <Grid emojis={results} mine={mine} onPick={onPick} />
          ) : (
            <p className="py-8 text-center text-[13px] text-muted">No emoji found</p>
          )
        ) : (
          EMOJI_CATEGORIES.map((c) => (
            <section key={c.name} aria-label={c.name}>
              <h3 className="sticky top-0 z-[1] bg-surface py-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{c.name}</h3>
              <Grid emojis={c.emojis} mine={mine} onPick={onPick} />
            </section>
          ))
        )}
      </div>
    </div>
  );
}

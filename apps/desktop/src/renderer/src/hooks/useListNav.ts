// Keyboard choice in a typed-into list (⌘K palette, ⌘T box): ↑↓ move, ↵ runs, esc closes.
import { useEffect, useState } from "react";

export function useListNav<T extends { run: () => void }>(items: T[], close: () => void, query: string) {
  const [index, setIndex] = useState(0);
  // A new query starts back at the top hit.
  useEffect(() => setIndex(0), [query]);
  const run = (i: number) => {
    const item = items[i];
    if (!item) return;
    close();
    item.run();
  };
  const navKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(index);
    } else if (e.key === "Escape") close();
  };
  return { index, setIndex, run, navKey };
}

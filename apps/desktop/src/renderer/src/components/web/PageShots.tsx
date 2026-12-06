// The pages' snapshots, where the pages were, while the UI is drawn over them
// (core/page-cover). Inside #root: above the content (z-20), under what's drawn
// over it: an undocked title bar (z-30), the undocked sidebar, menus, dialogs.
import { usePageShots } from "@/core/page-cover";

export function PageShots() {
  const shots = usePageShots((s) => s.shots);
  if (!shots.length) return null;
  return (
    <>
      {shots.map((s, i) => (
        <img
          key={i}
          src={s.url}
          alt=""
          aria-hidden="true"
          data-page-shot=""
          draggable={false}
          className="pointer-events-none fixed z-20 object-cover object-left-top select-none"
          style={{ left: s.rect.x, top: s.rect.y, width: s.rect.width, height: s.rect.height }}
        />
      ))}
    </>
  );
}

import { Check } from "lucide-react";
import { setTheme, THEMES, useTheme, type ThemeId } from "@/core/theme";
import { isPhonePlatform } from "../../../../shared/platform";
import { config } from "@/core/config";
import { Section } from "./parts";
import { AddressBarSection, TitleBarsSection } from "./TitleBarsSection";
import { useBrand } from "@/core/brand";

/** A tiny picture of the theme: sidebar, a received and a sent bubble. */
const SWATCH: Record<ThemeId, { side: string; main: string; inB: string; outB: string; accent: string; line: string }> = {
  new: { side: "#eef2f6", main: "#ffffff", inB: "#eef2f6", outB: "#dde6f0", accent: "#223e63", line: "#d6dee7" },
  dark: { side: "#111821", main: "#0f151c", inB: "#1b2530", outB: "#24364d", accent: "#8fb3e0", line: "#2a3644" },
  classic: { side: "#f1eff3", main: "#fbfafc", inB: "#ffffff", outB: "#ede6f5", accent: "#6b4e8f", line: "#e5e0e9" },
};

function Preview({ id }: { id: ThemeId }) {
  const c = SWATCH[id];
  return (
    <div className="flex h-[92px] overflow-hidden rounded-[10px] border" style={{ borderColor: c.line, background: c.main }} aria-hidden="true">
      <div className="w-[34%] space-y-1.5 p-2" style={{ background: c.side, borderRight: `1px solid ${c.line}` }}>
        <div className="h-2 w-8 rounded-full" style={{ background: c.accent }} />
        <div className="h-3 rounded-[4px]" style={{ background: c.main, border: `1px solid ${c.line}` }} />
        <div className="h-3 rounded-[4px] opacity-70" style={{ background: c.outB }} />
      </div>
      <div className="flex flex-1 flex-col justify-center gap-1.5 p-2.5">
        <div className="h-3.5 w-[62%] rounded-[7px]" style={{ background: c.inB, border: `1px solid ${c.line}` }} />
        <div className="ml-auto h-3.5 w-[48%] rounded-[7px]" style={{ background: c.outB }} />
      </div>
    </div>
  );
}

export function AppearanceTab() {
  const { id } = useTheme();
  const { name: brand } = useBrand();
  return (
    <>
      <Section title="Appearance" description={`How ${brand} looks on this device.`}>
        <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={id === t.id}
              aria-label={`${t.label} theme`}
              onClick={() => setTheme(t.id)}
              className={`rounded-[12px] border p-2.5 text-left transition-colors ${id === t.id ? "border-accent bg-lavender-card shadow-[var(--w4-focus)]" : "border-line bg-surface hover:border-lavender-card-line"}`}
            >
              <Preview id={t.id} />
              <span className="mt-2.5 flex items-center gap-1.5 px-0.5 text-[14px] font-semibold text-ink">
                {t.label}
                {id === t.id && <Check size={14} className="text-accent" />}
              </span>
              <span className="mt-0.5 block px-0.5 text-[12px] leading-[17px] text-muted">{t.description}</span>
            </button>
          ))}
        </div>
      </Section>
      {/* Phones keep their title bars (there's no pointing at the top there); websites' address bar can still go. */}
      {isPhonePlatform(config.platform) ? <AddressBarSection /> : <TitleBarsSection />}
    </>
  );
}

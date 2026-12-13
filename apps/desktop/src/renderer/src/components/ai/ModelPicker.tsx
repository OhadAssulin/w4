// Choosing a model: vendor (GPT, Claude) → family (Sol, Astra, Luna, Terra; Sonnet, Opus, Haiku, Fable) →
// version, from what the active connection serves. "Always use the newest" stores "latest".

import { familyName, FAMILIES, groupCatalog, vendorName, type CatalogModel, type Family, type ModelChoice, type Vendor } from "@w4/ai";
import { Segmented } from "@/components/common/Fields";
import { useBrand } from "@/core/brand";

/** A vendor's default family when you switch to it: Sonnet for Claude, else the first it serves. */
function firstFamily(vendor: Vendor, families: Family[]): Family {
  const preferred = vendor === "claude" ? "sonnet" : FAMILIES.gpt[0];
  return families.includes(preferred) ? preferred : families[0]!;
}

export function ModelPicker({ catalog, choice, onChange }: { catalog: CatalogModel[]; choice: ModelChoice | null; onChange: (c: ModelChoice) => void }) {
  const { name } = useBrand();
  const groups = groupCatalog(catalog);
  if (!groups.length || !choice) return <p className="text-[13px] text-muted">The connection doesn't serve any GPT or Claude models {name} can use.</p>;
  const vendor = groups.find((g) => g.vendor === choice.vendor) ?? groups[0]!;
  const family = vendor.families.find((f) => f.family === choice.family) ?? vendor.families[0]!;
  const newest = family.versions[0]!;
  const latest = choice.version === "latest" || !family.versions.some((v) => v.version === choice.version);
  const pick = (patch: Partial<ModelChoice>) => onChange({ vendor: vendor.vendor, family: family.family, version: choice.version, ...patch });

  return (
    <div className="space-y-4 p-4">
      {groups.length > 1 && (
        <Segmented<Vendor>
          value={vendor.vendor}
          options={groups.map((g) => ({ value: g.vendor, label: vendorName(g.vendor) }))}
          onChange={(v) => {
            const families = groups.find((g) => g.vendor === v)!.families.map((f) => f.family);
            onChange({ vendor: v, family: firstFamily(v, families), version: "latest" });
          }}
        />
      )}
      <div className="flex items-center gap-3 max-[700px]:flex-col max-[700px]:items-start">
        <span className="w-[70px] shrink-0 text-[13px] text-muted">Family</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Model family">
          {vendor.families.map((f) => (
            <button
              key={f.family}
              type="button"
              role="radio"
              aria-checked={f.family === family.family}
              onClick={() => pick({ family: f.family, version: "latest" })}
              className={`h-8 rounded-full border px-3.5 text-[13px] transition-colors ${
                f.family === family.family ? "border-accent bg-lavender-row font-medium text-accent-strong" : "border-line bg-surface text-ink-2 hover:border-lavender-card-line"
              }`}
            >
              {familyName(f.family)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-3 max-[700px]:flex-col max-[700px]:items-start">
        <span className="w-[70px] shrink-0 text-[13px] text-muted">Version</span>
        <select
          aria-label="Model version"
          value={latest ? newest.version : choice.version}
          disabled={latest && choice.version === "latest"}
          onChange={(e) => pick({ version: e.target.value })}
          className="h-9 rounded-[8px] border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-lavender-card-line disabled:opacity-60"
        >
          {family.versions.map((v, i) => (
            <option key={v.id} value={v.version}>
              {v.version}
              {i === 0 ? " — newest" : ""}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          <input
            type="checkbox"
            checked={choice.version === "latest"}
            onChange={(e) => pick({ version: e.target.checked ? "latest" : newest.version })}
            className="h-4 w-4 accent-[var(--w4-accent)]"
          />
          Always use the newest
        </label>
      </div>
    </div>
  );
}

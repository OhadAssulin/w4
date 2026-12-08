import { formatPrice, priceLabel, type PricingType } from "@w4/events";
import { TextField } from "@/components/common/Fields";
import { FieldLabel } from "../DeveloperFields";
import { toCents, type DeveloperForm } from "../developer-form";

type SetField = <K extends keyof DeveloperForm>(key: K, value: DeveloperForm[K]) => void;

const TYPES: { value: PricingType; label: string; hint: string }[] = [
  { value: "free", label: "Free", hint: "No charge." },
  { value: "sample", label: "Free sample", hint: "Free to try; you describe the limit." },
  { value: "subscription", label: "Subscription", hint: "Monthly or yearly, with an optional free trial." },
  { value: "one_time", label: "One-time", hint: "Paid once when someone adds it." },
  { value: "usage", label: "Per use", hint: "Charged per task, report…" },
];

/** How the agent is priced: free, a free sample, or paid (and how). */
export function PricingFields({ form, set, error }: { form: DeveloperForm; set: SetField; error: string | null }) {
  const paid = form.pricingType !== "free" && form.pricingType !== "sample";
  const cents = toCents(form.price);
  const preview = paid && cents
    ? priceLabel({ type: form.pricingType, amount: cents, currency: form.currency, period: form.period, unit: form.unit || undefined, label: "" })
    : null;
  return (
    <div>
      <FieldLabel hint="Payments are simulated until they ship: the whole flow is real, no money moves">Pricing</FieldLabel>
      <div className="grid grid-cols-5 gap-1.5 max-[700px]:grid-cols-3" role="radiogroup" aria-label="Pricing">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={form.pricingType === t.value}
            title={t.hint}
            onClick={() => set("pricingType", t.value)}
            className={`rounded-[9px] border px-2 py-2 text-[13px] transition-colors ${
              form.pricingType === t.value ? "border-lavender-card-line bg-lavender-card font-medium text-accent-strong" : "border-line text-ink hover:border-lavender-card-line"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {paid ? (
        <div className="mt-3 grid grid-cols-[1fr_110px_1fr] gap-3">
          <TextField label="Price" inputMode="decimal" value={form.price} placeholder="8" prefix={form.currency === "USD" ? "$" : form.currency} onChange={(e) => set("price", e.target.value)} error={error} />
          <label className="block">
            <FieldLabel>Currency</FieldLabel>
            <select value={form.currency} onChange={(e) => set("currency", e.target.value)} className="h-11 w-full rounded-[9px] border border-line bg-surface px-2 text-[15px] text-ink outline-none">
              {["USD", "EUR", "GBP", "ILS"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {form.pricingType === "subscription" && (
            <label className="block">
              <FieldLabel>Billed</FieldLabel>
              <select value={form.period} onChange={(e) => set("period", e.target.value as DeveloperForm["period"])} className="h-11 w-full rounded-[9px] border border-line bg-surface px-2 text-[15px] text-ink outline-none">
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
              </select>
            </label>
          )}
          {form.pricingType === "usage" && <TextField label="Per" value={form.unit} placeholder="report" maxLength={30} onChange={(e) => set("unit", e.target.value)} />}
          {form.pricingType === "subscription" && (
            <TextField label="Free trial (days)" inputMode="numeric" value={form.trialDays} placeholder="7" onChange={(e) => set("trialDays", e.target.value.replace(/\D/g, ""))} hint="0 for none" />
          )}
        </div>
      ) : (
        <TextField
          className="mt-3"
          label="Label on the store card"
          value={form.freeLabel}
          maxLength={40}
          placeholder={form.pricingType === "sample" ? "Free sample: 3 briefings" : "Free"}
          onChange={(e) => set("freeLabel", e.target.value)}
        />
      )}
      {preview && (
        <p className="mt-2 text-[12px] text-muted">
          Shows as <b className="font-semibold text-ink-2">{preview}</b>
          {form.pricingType === "subscription" && Number(form.trialDays) > 0 ? `, ${form.trialDays}-day free trial` : ""}. You earn {formatPrice(cents ?? 0, form.currency)} per {form.pricingType === "usage" ? form.unit || "use" : form.pricingType === "subscription" ? form.period : "purchase"} once payments ship.
        </p>
      )}
    </div>
  );
}

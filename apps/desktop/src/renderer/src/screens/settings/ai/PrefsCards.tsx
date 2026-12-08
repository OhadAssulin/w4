// Settings → AI → your language (Translate's target, Explain's answers) and the feature switches.

import { languageName, type AiFeature } from "@w4/ai";
import { X } from "lucide-react";
import { Toggle } from "@/components/common/Fields";
import { ai, aiAction, yourLanguage } from "@/core/ai/store";
import { CATCH_UP_AT, type AiPrefs, type AiState, type CatchUpAt } from "../../../../../shared/ai";
import { Card, Row } from "../parts";

/** The languages offered (others can be typed by tag later); named in English, as prompts name them. */
const LANGUAGES = ["en", "he", "ar", "ru", "uk", "es", "fr", "de", "it", "pt", "nl", "pl", "tr", "fa", "hi", "zh", "ja", "ko", "th", "el", "sv", "da", "no", "fi", "cs", "hu", "ro", "id", "vi"];

const savePrefs = (patch: Partial<AiPrefs>) => void aiAction(() => ai!.setPrefs(patch));

const selectCls = "h-9 rounded-[8px] border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-lavender-card-line";

export function LanguageCard({ state }: { state: AiState }) {
  const language = yourLanguage(state);
  const also = state.prefs.alsoRead;
  const options = [...new Set([language, ...LANGUAGES])];
  const addable = options.filter((l) => l !== language && !also.includes(l));
  return (
    <Card>
      <Row label="Your language" description="Translations go into it, and Explain answers in it.">
        <select aria-label="Your language" value={language} onChange={(e) => savePrefs({ language: e.target.value })} className={selectCls}>
          {options.map((l) => (
            <option key={l} value={l}>{languageName(l)}</option>
          ))}
        </select>
      </Row>
      <Row label="Also read" description="Text in these isn't offered for translation first.">
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {also.map((l) => (
            <span key={l} className="inline-flex h-8 items-center gap-1 rounded-full bg-lavender pr-1.5 pl-3 text-[13px] text-accent-strong">
              {languageName(l)}
              <button type="button" aria-label={`Remove ${languageName(l)}`} onClick={() => savePrefs({ alsoRead: also.filter((x) => x !== l) })} className="rounded-full p-0.5 hover:bg-lavender-row">
                <X size={13} />
              </button>
            </span>
          ))}
          <select aria-label="Add a language you read" value="" onChange={(e) => e.target.value && savePrefs({ alsoRead: [...also, e.target.value] })} className={selectCls}>
            <option value="">Add…</option>
            {addable.map((l) => (
              <option key={l} value={l}>{languageName(l)}</option>
            ))}
          </select>
        </div>
      </Row>
    </Card>
  );
}

const FEATURES: { feature: AiFeature; label: string; description: string }[] = [
  { feature: "summaries", label: "Summaries", description: "Of selected text, and of a conversation so far." },
  { feature: "catch-up", label: "Catch me up", description: "Offered when you open a conversation with many new messages." },
  { feature: "translate", label: "Translate", description: "A message, under its bubble; or a selection." },
  { feature: "explain", label: "Explain", description: "A term, code or a quote, in the conversation's context." },
  { feature: "rewrite", label: "Rewrite in the composer", description: "Shorter, clearer, friendlier, more formal, fixed or translated." },
  { feature: "draft-reply", label: "Draft a reply", description: "Suggestions you edit and send yourself." },
  { feature: "action-items", label: "Action items and dates", description: "A checklist everyone can tick, and dates for your calendar." },
];

export function FeaturesCard({ state }: { state: AiState }) {
  const { features, catchUpAt } = state.prefs;
  return (
    <Card>
      {FEATURES.map(({ feature, label, description }) => (
        <Row key={feature} label={label} description={description}>
          <div className="flex items-center gap-3">
            {feature === "catch-up" && (
              <label className="flex items-center gap-2 text-[13px] text-muted">
                from
                <select aria-label="Catch me up from" value={catchUpAt} onChange={(e) => savePrefs({ catchUpAt: Number(e.target.value) as CatchUpAt })} className={selectCls}>
                  {CATCH_UP_AT.map((n) => (
                    <option key={n} value={n}>{n} new</option>
                  ))}
                </select>
              </label>
            )}
            <Toggle label={label} checked={features[feature]} onChange={(on) => savePrefs({ features: { ...features, [feature]: on } })} />
          </div>
        </Row>
      ))}
    </Card>
  );
}

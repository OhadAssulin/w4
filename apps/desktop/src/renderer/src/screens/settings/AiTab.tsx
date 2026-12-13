// Settings → AI: the App AI switch (this device only), then where requests go, the model, your language and
// each feature's switch. While App AI is off, only the switch shows. See docs/plan/ai/1-connection.md.

import { modelLabel } from "@w4/ai";
import { Sparkles } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/common/Button";
import { Toggle } from "@/components/common/Fields";
import { ModelPicker } from "@/components/ai/ModelPicker";
import { ai, aiAction, startAi, useAi } from "@/core/ai/store";
import type { AiState } from "../../../../shared/ai";
import { ConnectionCard } from "./ai/ConnectionCard";
import { FeaturesCard, LanguageCard } from "./ai/PrefsCards";
import { Card, Row, Section } from "./parts";
import { useBrand } from "@/core/brand";

/** Who gets the text, for the privacy note. */
function recipient(state: AiState): string {
  if (state.source === "device") return `${state.host} (the LiteLLM proxy Claude Code uses)`;
  return state.model?.vendor === "gpt" ? `OpenAI (${state.host})` : `Anthropic (${state.host})`;
}

function PrivacyNote({ state }: { state: AiState }) {
  const { name: brand } = useBrand();
  if (!state.enabled || !state.host || state.noted.includes(state.host)) return null;
  return (
    <div role="note" className="mt-3 flex items-start gap-3 rounded-[10px] bg-lavender px-4 py-3 text-[13px] leading-[19px] text-ink-2">
      <p className="min-w-0 flex-1">
        Text you choose is sent to {recipient(state)}, from this device. {brand}'s servers never see it. Others in the conversation aren't told.
      </p>
      <Button size="sm" variant="soft" onClick={() => void aiAction(() => ai!.noteSeen(state.host!))}>Got it</Button>
    </div>
  );
}

/** A key is saved (or arrived from another device) while App AI is off here. */
function waitingKey(state: AiState): string | null {
  const key = Object.values(state.keys)[0];
  if (state.enabled || !key) return null;
  return key.from ? `A key from your ${key.from} is ready. Turn on App AI to use it.` : "Your API key is saved. Turn on App AI to use it.";
}

export function AiTab() {
  const state = useAi((s) => s.state);
  const { name: brand } = useBrand();
  useEffect(() => {
    startAi();
    // Settings is where the device's setup is looked for again (local files only, no network).
    const bridge = ai;
    if (bridge) void aiAction(() => bridge.detect());
  }, []);
  if (!ai) return <Section title="AI" description="App AI isn't available on this device.">{null}</Section>;
  if (!state) return null;
  const waiting = waitingKey(state);
  return (
    <>
      <Section title="AI" description="Summaries, translation and writing help, on your own model.">
        <Card>
          <Row
            icon={<Sparkles size={17} />}
            label="App AI"
            description={waiting ?? `${brand} sends the text you choose to the model you pick, from this device. ${brand} never sees it.`}
          >
            <Toggle label="App AI" checked={state.enabled} onChange={(on) => void aiAction(() => ai!.setEnabled(on))} />
          </Row>
        </Card>
        <PrivacyNote state={state} />
      </Section>
      {state.enabled && (
        <>
          <Section title="Connection" description="Where requests go. Only this device sends them.">
            <ConnectionCard state={state} />
          </Section>
          <Section title="Model" description={state.model ? `Using ${modelLabel(state.model)}.` : "Pick a model once the connection works."}>
            <Card>
              <ModelPicker catalog={state.catalog} choice={state.choice} onChange={(c) => void aiAction(() => ai!.setModel(c))} />
              {state.notice && <p className="border-t border-line-soft px-4 py-3 text-[13px] text-warn-ink">{state.notice}</p>}
            </Card>
          </Section>
          <Section title="Language">
            <LanguageCard state={state} />
          </Section>
          <Section title="Features" description="Each shows only while it's on here.">
            <FeaturesCard state={state} />
          </Section>
        </>
      )}
    </>
  );
}

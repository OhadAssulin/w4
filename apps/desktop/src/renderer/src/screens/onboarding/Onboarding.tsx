// First sign-in: profile → recovery key → meet a first agent → find friends.
import type { AgentRecord } from "@w4/events";
import { useState } from "react";
import { takePendingInvite } from "@/hooks/useDeepLinks";
import { markOnboarded } from "@/core/session";
import { useUi } from "@/stores/ui";
import { OnboardingFrame } from "./OnboardingFrame";
import { FriendsPreview, StepFriends } from "./StepFriends";
import { ProfilePreview, StepProfile, type ProfileDraft } from "./StepProfile";
import { RecoveryPreview, StepRecovery } from "./StepRecovery";
import { AgentPreview, StepAgent } from "./StepAgent";

type Step = "profile" | "recovery" | "agent" | "friends";
const ORDER: Step[] = ["profile", "recovery", "agent", "friends"];

function finish(agentRoomId: string | null): void {
  markOnboarded();
  if (agentRoomId) useUi.getState().go({ type: "room", roomId: agentRoomId });
  const token = takePendingInvite();
  if (token) useUi.getState().set({ modal: { type: "invite-link", token } });
}

export function Onboarding() {
  const [step, setStep] = useState<Step>("profile");
  const [agentRoomId, setAgentRoomId] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentRecord | undefined>(undefined);
  const [draft, setDraft] = useState<ProfileDraft>({ name: "", handle: "", photo: null });
  const index = ORDER.indexOf(step);
  const aside =
    step === "profile" ? (
      <ProfilePreview name={draft.name} handle={draft.handle} photo={draft.photo} />
    ) : step === "recovery" ? (
      <RecoveryPreview />
    ) : step === "agent" ? (
      <AgentPreview agent={agent} />
    ) : (
      <FriendsPreview />
    );
  return (
    <OnboardingFrame step={index} total={ORDER.length} aside={aside}>
      {step === "profile" && <StepProfile onDone={() => setStep("recovery")} onPreview={setDraft} />}
      {step === "recovery" && <StepRecovery onDone={() => setStep("agent")} />}
      {step === "agent" && (
        <StepAgent
          selected={agent}
          onSelect={setAgent}
          onDone={(roomId) => {
            setAgentRoomId(roomId);
            setStep("friends");
          }}
          onSkip={() => setStep("friends")}
        />
      )}
      {step === "friends" && <StepFriends onDone={() => finish(agentRoomId)} />}
    </OnboardingFrame>
  );
}

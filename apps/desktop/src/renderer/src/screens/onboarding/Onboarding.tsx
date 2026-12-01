// First sign-in: profile → recovery key → meet Scout → find friends.
import { useState } from "react";
import { takePendingInvite } from "@/hooks/useDeepLinks";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { OnboardingFrame } from "./OnboardingFrame";
import { FriendsPreview, StepFriends } from "./StepFriends";
import { ProfilePreview, StepProfile, type ProfileDraft } from "./StepProfile";
import { RecoveryPreview, StepRecovery } from "./StepRecovery";
import { ScoutPreview, StepScout } from "./StepScout";

type Step = "profile" | "recovery" | "scout" | "friends";
const ORDER: Step[] = ["profile", "recovery", "scout", "friends"];

function finish(scoutRoomId: string | null): void {
  useSession.getState().set({ phase: "ready", isNew: false });
  if (scoutRoomId) useUi.getState().go({ type: "room", roomId: scoutRoomId });
  const token = takePendingInvite();
  if (token) useUi.getState().set({ modal: { type: "invite-link", token } });
}

export function Onboarding() {
  const [step, setStep] = useState<Step>("profile");
  const [scoutRoomId, setScoutRoomId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>({ name: "", handle: "", photo: null });
  const index = ORDER.indexOf(step);
  const aside =
    step === "profile" ? (
      <ProfilePreview name={draft.name} handle={draft.handle} photo={draft.photo} />
    ) : step === "recovery" ? (
      <RecoveryPreview />
    ) : step === "scout" ? (
      <ScoutPreview />
    ) : (
      <FriendsPreview />
    );
  return (
    <OnboardingFrame step={index} total={ORDER.length} aside={aside}>
      {step === "profile" && <StepProfile onDone={() => setStep("recovery")} onPreview={setDraft} />}
      {step === "recovery" && <StepRecovery onDone={() => setStep("scout")} />}
      {step === "scout" && (
        <StepScout
          onDone={(roomId) => {
            setScoutRoomId(roomId);
            setStep("friends");
          }}
          onSkip={() => setStep("friends")}
        />
      )}
      {step === "friends" && <StepFriends onDone={() => finish(scoutRoomId)} />}
    </OnboardingFrame>
  );
}

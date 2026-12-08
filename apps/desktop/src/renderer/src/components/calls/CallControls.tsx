import { LayoutGrid, MessageCircle, Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff, Users } from "lucide-react";
import type { ReactNode } from "react";
import { leaveCall, setCamera, setMic, setScreenShare } from "@/core/calls/calls";
import { useCalls } from "@/core/calls/store";
import { config } from "@/core/config";
import { isPhonePlatform } from "../../../../shared/platform";
import { useUi } from "@/stores/ui";
import { usePhone } from "@/hooks/usePhone";
import { DeviceMenu } from "./DeviceMenu";

function Control({ label, on, danger, onClick, children }: { label: string; on?: boolean; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
        danger ? "bg-danger text-white hover:brightness-95" : on === false ? "bg-surface text-stage-2 hover:bg-surface/90" : "bg-surface/12 text-white hover:bg-surface/20"
      }`}
    >
      {children}
    </button>
  );
}

const run = (fn: () => Promise<void>, what: string) =>
  void fn().catch((err: Error) => useUi.getState().toast(err.message || `Couldn't ${what}.`, "error"));

/** Mic, camera, screen share, call/app toggle and hang up. */
export function CallControls({ hasApp, compact }: { hasApp: boolean; compact?: boolean }) {
  const active = useCalls((s) => s.active);
  const panel = useCalls((s) => s.panel);
  const set = useCalls((s) => s.set);
  const phone = usePhone();
  if (!active) return null;
  return (
    <div className={`flex items-center justify-center ${compact ? "gap-2" : "gap-3"}`}>
      <Control label={active.micOn ? "Mute" : "Unmute"} on={active.micOn} onClick={() => run(() => setMic(!active.micOn), "change the microphone")}>
        {active.micOn ? <Mic size={19} /> : <MicOff size={19} />}
      </Control>
      {!compact && <DeviceMenu kinds={["audioinput", "audiooutput"]} label="Choose microphone and speaker" />}
      <Control label={active.camOn ? "Turn camera off" : "Turn camera on"} on={active.camOn} onClick={() => run(() => setCamera(!active.camOn), "change the camera")}>
        {active.camOn ? <Video size={19} /> : <VideoOff size={19} />}
      </Control>
      {!compact && <DeviceMenu kinds={["videoinput"]} label="Choose camera" />}
      {!isPhonePlatform(config.platform) && <Control label={active.sharing ? "Stop sharing" : "Share screen"} onClick={() => run(() => setScreenShare(!active.sharing), "share your screen")}>
        <MonitorUp size={19} className={active.sharing ? "text-call-soft" : ""} />
      </Control>}
      {hasApp && (
        <Control label={panel === "call" ? "Show the app" : "Show the call"} onClick={() => set({ panel: panel === "call" ? "app" : "call" })}>
          {panel === "call" ? <LayoutGrid size={19} /> : <Users size={19} />}
        </Control>
      )}
      {/* A phone has no room for the chat beside the call: this shows it, under a call bar. */}
      {phone && panel === "call" && !compact && (
        <Control label="Show the chat" onClick={() => set({ panel: "chat" })}>
          <MessageCircle size={19} />
        </Control>
      )}
      <Control label="Leave call" danger onClick={() => run(leaveCall, "leave the call")}>
        <PhoneOff size={19} />
      </Control>
    </div>
  );
}

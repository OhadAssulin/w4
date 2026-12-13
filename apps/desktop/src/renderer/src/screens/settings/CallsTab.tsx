import { Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { switchDevice } from "@/core/calls/calls";
import { chosenDevice, deviceLabel, useDevices, type DeviceKind } from "@/core/calls/devices";
import { useCalls } from "@/core/calls/store";
import { useUi } from "@/stores/ui";
import { Card, Row, Section } from "./parts";
import { useBrand } from "@/core/brand";

function DeviceSelect({ kind, devices, label, value, onChange }: { kind: DeviceKind; devices: MediaDeviceInfo[]; label: string; value: string | undefined; onChange: (id: string) => void }) {
  return (
    <select
      aria-label={label}
      data-device-kind={kind}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      disabled={devices.length === 0}
      className="h-9 w-[280px] max-w-full truncate max-[700px]:w-full rounded-[8px] border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-lavender-card-line"
    >
      {devices.length === 0 && <option value="">No {label.toLowerCase()} found</option>}
      {devices.map((d) => (
        <option key={d.deviceId} value={d.deviceId}>
          {deviceLabel(d)}
        </option>
      ))}
    </select>
  );
}

/** Live input level for the chosen microphone. */
function MicLevel({ deviceId }: { deviceId: string | undefined }) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let frame = 0;
    let stopped = false;
    void navigator.mediaDevices
      .getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(s).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
          frame = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => setLevel(0));
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
    };
  }, [deviceId]);
  return (
    <div className="mt-2 h-1.5 w-[280px] max-w-full max-[700px]:w-full overflow-hidden rounded-full bg-line-soft" aria-label="Microphone level" data-level={level.toFixed(2)}>
      <div className="h-full rounded-full bg-call transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
    </div>
  );
}

function CameraPreview({ deviceId }: { deviceId: string | undefined }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    void navigator.mediaDevices
      .getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : true })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (ref.current) ref.current.srcObject = s;
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [deviceId]);
  return <video ref={ref} autoPlay playsInline muted aria-label="Camera preview" className="mt-3 aspect-video w-[280px] max-w-full max-[700px]:w-full -scale-x-100 rounded-[10px] bg-stage-2 object-cover" />;
}

/** A short chime through the chosen speaker. */
async function testSpeaker(deviceId: string | undefined): Promise<void> {
  const ctx = new AudioContext() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
  if (deviceId && deviceId !== "default" && ctx.setSinkId) await ctx.setSinkId(deviceId);
  const t = ctx.currentTime + 0.05;
  for (const [at, freq] of [[0, 660], [0.18, 880], [0.36, 990]] as const) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t + at);
    gain.gain.exponentialRampToValueAtTime(0.15, t + at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t + at);
    osc.stop(t + at + 0.4);
  }
  setTimeout(() => void ctx.close(), 1200);
}

export function CallsTab() {
  const { mics, cameras, speakers } = useDevices();
  const inCall = useCalls((s) => Boolean(s.active));
  const [, bump] = useState(0);
  const { name: brand } = useBrand();
  const pick = (kind: DeviceKind) => (id: string) => {
    void switchDevice(kind, id)
      .then(() => bump((n) => n + 1))
      .catch(() => useUi.getState().toast("Couldn't switch to that device.", "error"));
  };
  const mic = chosenDevice("audioinput", mics);
  const camera = chosenDevice("videoinput", cameras);
  const speaker = chosenDevice("audiooutput", speakers);
  return (
    <Section title="Calls" description={`Which microphone, camera and speaker ${brand} uses. Saved on this device; changes apply right away, even during a call.`}>
      <Card>
        <Row label="Microphone" description={inCall ? "In a call: the level meter is paused." : "Speak to check the level."}>
          <div>
            <DeviceSelect kind="audioinput" devices={mics} label="Microphone" value={mic} onChange={pick("audioinput")} />
            {!inCall && <MicLevel deviceId={mic} />}
          </div>
        </Row>
        <Row label="Camera" description={inCall ? "In a call: the preview is paused." : undefined}>
          <div>
            <DeviceSelect kind="videoinput" devices={cameras} label="Camera" value={camera} onChange={pick("videoinput")} />
            {!inCall && <CameraPreview deviceId={camera} />}
          </div>
        </Row>
        <Row label="Speaker">
          <div className="flex items-center gap-2">
            <DeviceSelect kind="audiooutput" devices={speakers} label="Speaker" value={speaker} onChange={pick("audiooutput")} />
            <Button size="sm" icon={<Volume2 size={14} />} onClick={() => void testSpeaker(speaker)}>
              Play test sound
            </Button>
          </div>
        </Row>
      </Card>
    </Section>
  );
}

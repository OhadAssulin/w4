// Joining and leaving calls. One call at a time.
//   Membership: MatrixRTC in the Matrix room (matrix-js-sdk), which also rings
//   people and shares each participant's media key over encrypted to-device messages.
//   Media: LiveKit, with per-participant end-to-end encryption using those keys.
import { EventTimeline, EventType } from "matrix-js-sdk";
import { MatrixRTCSessionEvent, type MatrixRTCSession } from "matrix-js-sdk/lib/matrixrtc/index.js";
import { ConnectionState, Room, RoomEvent, Track, type Participant } from "livekit-client";
import E2EEWorker from "livekit-client/e2ee-worker?worker";
import { api } from "../api";
import { config } from "../config";
import { mx } from "../matrix/client";
import { preferredDevice, setPreferredDevice, type DeviceKind } from "./devices";
import { MatrixKeyProvider } from "./key-provider";
import { startRinging, stopRinging } from "./ringtone";
import { useUi } from "@/stores/ui";
import { useCalls, type CallParticipant } from "./store";

interface Live {
  roomId: string;
  /** A 1:1 call ends when the other person leaves. */
  oneToOne: boolean;
  hadOthers: boolean;
  room: Room;
  session: MatrixRTCSession;
  keys: MatrixKeyProvider;
  encrypted: Set<string>;
  offKeys: () => void;
}

let live: Live | null = null;

export const userIdOf = (identity: string) => identity.slice(0, identity.lastIndexOf(":")) || identity;

function snapshot(l: Live): CallParticipant[] {
  const all: Participant[] = [l.room.localParticipant, ...l.room.remoteParticipants.values()];
  return all.map((p) => ({
    identity: p.identity,
    userId: userIdOf(p.identity),
    isLocal: p === l.room.localParticipant,
    micOn: p.isMicrophoneEnabled,
    speaking: p.isSpeaking,
    camera: (p.getTrackPublication(Track.Source.Camera)?.videoTrack ?? null) as CallParticipant["camera"],
    screen: (p.getTrackPublication(Track.Source.ScreenShare)?.videoTrack ?? null) as CallParticipant["screen"],
    encrypted: p === l.room.localParticipant ? l.room.isE2EEEnabled : l.encrypted.has(p.identity),
  }));
}

function publish(l: Live): void {
  if (live !== l) return;
  const me = l.room.localParticipant;
  if (l.room.remoteParticipants.size > 0) l.hadOthers = true;
  useCalls.getState().set({ participants: snapshot(l) });
  useCalls.getState().setActive({ micOn: me.isMicrophoneEnabled, camOn: me.isCameraEnabled, sharing: me.isScreenShareEnabled });
}

/** Group rooms made before calls existed only let admins write call membership; fix it if we can. */
async function ensureCallsAllowed(roomId: string): Promise<void> {
  const client = mx();
  const room = client.getRoom(roomId);
  const me = client.getSafeUserId();
  const state = room?.getLiveTimeline().getState(EventTimeline.FORWARDS);
  if (!room || !state || state.maySendStateEvent(EventType.GroupCallMemberPrefix, me)) return;
  if (!state.maySendStateEvent(EventType.RoomPowerLevels, me)) {
    throw new Error("Calls aren't turned on in this conversation yet. Ask whoever created it to start a call first.");
  }
  const pl = (state.getStateEvents(EventType.RoomPowerLevels, "")?.getContent() ?? {}) as { events?: Record<string, number> };
  await client.sendStateEvent(roomId, EventType.RoomPowerLevels, { ...pl, events: { ...pl.events, [EventType.GroupCallMemberPrefix]: 0 } } as never, "");
}

export function currentCallRoom(): string | null {
  return live?.roomId ?? null;
}

export async function startCall(roomId: string, opts: { video: boolean; ring: boolean; oneToOne?: boolean }): Promise<void> {
  if (live?.roomId === roomId) return;
  if (live) await leaveCall();
  const client = mx();
  const matrixRoom = client.getRoom(roomId);
  if (!matrixRoom) throw new Error("This conversation isn't available.");
  stopRinging();
  useCalls.getState().set({
    active: { roomId, status: "connecting", micOn: true, camOn: opts.video, sharing: false, startedAt: Date.now() },
    participants: [],
    incoming: null,
    panel: "call",
  });
  try {
    const { token, room: alias } = await api.callToken(roomId);
    await ensureCallsAllowed(roomId);
    const keys = new MatrixKeyProvider();
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      e2ee: { keyProvider: keys, worker: new E2EEWorker() },
      // Remembered devices (a missing one falls back to the default: deviceId is a preference, not exact).
      audioCaptureDefaults: { deviceId: preferredDevice("audioinput") },
      videoCaptureDefaults: { deviceId: preferredDevice("videoinput") },
      audioOutput: { deviceId: preferredDevice("audiooutput") },
    });
    const session = client.matrixRTC.getRoomSession(matrixRoom);
    const onKey = (key: Uint8Array, index: number, _m: unknown, identity: string) => void keys.setKey(key, index, identity);
    session.on(MatrixRTCSessionEvent.EncryptionKeyChanged, onKey);
    const l: Live = { roomId, oneToOne: Boolean(opts.oneToOne), hadOthers: false, room, session, keys, encrypted: new Set(), offKeys: () => session.off(MatrixRTCSessionEvent.EncryptionKeyChanged, onKey) };
    live = l;
    wireRoom(l);
    await room.setE2EEEnabled(true);
    const userId = client.getSafeUserId();
    const deviceId = client.getDeviceId() ?? "";
    session.join(
      { userId, deviceId, memberId: `${userId}:${deviceId}` },
      [{ type: "livekit", livekit_service_url: `${config.apiUrl}/calls`, livekit_alias: alias }],
      { manageMediaKeys: true, notificationType: opts.ring ? "ring" : "notification", callIntent: opts.video ? "m.video" : "m.audio" },
    );
    session.reemitEncryptionKeys();
    await room.connect(config.callsUrl, token);
    await room.localParticipant.setMicrophoneEnabled(true);
    if (opts.video) await room.localParticipant.setCameraEnabled(true).catch(() => undefined);
    publish(l);
  } catch (err) {
    await leaveCall();
    throw err;
  }
}

function wireRoom(l: Live): void {
  const update = () => publish(l);
  // Remote voices play through hidden <audio> elements (LiveKit leaves that to the app).
  l.room.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind !== Track.Kind.Audio) return;
    const el = track.attach();
    el.dataset.w4Call = "audio";
    document.body.appendChild(el);
  });
  l.room.on(RoomEvent.TrackUnsubscribed, (track) => {
    for (const el of track.detach()) el.remove();
  });
  l.room.on(RoomEvent.ParticipantDisconnected, () => {
    if (live !== l || !l.oneToOne || !l.hadOthers || l.room.remoteParticipants.size > 0) return;
    void leaveCall().then(() => useUi.getState().toast("Call ended"));
  });
  for (const ev of [
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
    RoomEvent.TrackSubscribed,
    RoomEvent.TrackUnsubscribed,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.LocalTrackPublished,
    RoomEvent.LocalTrackUnpublished,
    RoomEvent.ActiveSpeakersChanged,
  ]) {
    l.room.on(ev, update);
  }
  l.room.on(RoomEvent.ParticipantEncryptionStatusChanged, (enabled, participant) => {
    if (!participant) return;
    if (enabled) l.encrypted.add(participant.identity);
    else l.encrypted.delete(participant.identity);
    update();
  });
  l.room.on(RoomEvent.ConnectionStateChanged, (state) => {
    if (live !== l) return;
    const status = state === ConnectionState.Connected ? "connected" : state === ConnectionState.Reconnecting ? "reconnecting" : "connecting";
    useCalls.getState().setActive({ status });
  });
  l.room.on(RoomEvent.Disconnected, () => {
    if (live === l) void leaveCall();
  });
}

export async function leaveCall(): Promise<void> {
  const l = live;
  live = null;
  stopRinging();
  useCalls.getState().set({ active: null, participants: [] });
  if (!l) return;
  l.offKeys();
  for (const el of document.querySelectorAll("[data-w4-call='audio']")) el.remove();
  await l.room.disconnect().catch(() => undefined);
  await l.session.leave().catch(() => undefined);
}

export async function setMic(on: boolean): Promise<void> {
  if (!live) return;
  await live.room.localParticipant.setMicrophoneEnabled(on);
  publish(live);
}

export async function setCamera(on: boolean): Promise<void> {
  if (!live) return;
  await live.room.localParticipant.setCameraEnabled(on);
  publish(live);
}

export async function setScreenShare(on: boolean): Promise<void> {
  if (!live) return;
  await live.room.localParticipant.setScreenShareEnabled(on, { audio: false });
  publish(live);
}

export interface MediaStats {
  /** Audio energy after decoding: only non-zero if decryption worked. */
  audioEnergy: number;
  /** Video frames decoded: only grows if decryption worked. */
  framesDecoded: number;
}

/** Use this microphone / camera / speaker from now on (and right away in a call). */
export async function switchDevice(kind: DeviceKind, deviceId: string): Promise<void> {
  setPreferredDevice(kind, deviceId);
  if (!live) return;
  await live.room.switchActiveDevice(kind, deviceId);
  publish(live);
}

/** The device a call is using right now, if any. */
export function activeDevice(kind: DeviceKind): string | undefined {
  return live?.room.getActiveDevice(kind);
}

/** For the harness: proof that media from each remote participant decrypts and decodes. */
export async function callStats(): Promise<Record<string, MediaStats>> {
  const out: Record<string, MediaStats> = {};
  for (const p of live?.room.remoteParticipants.values() ?? []) {
    const row: MediaStats = { audioEnergy: 0, framesDecoded: 0 };
    for (const pub of p.trackPublications.values()) {
      const report = await pub.track?.getRTCStatsReport?.();
      report?.forEach((s: { type: string; totalAudioEnergy?: number; framesDecoded?: number }) => {
        if (s.type !== "inbound-rtp") return;
        row.audioEnergy += s.totalAudioEnergy ?? 0;
        row.framesDecoded += s.framesDecoded ?? 0;
      });
    }
    out[userIdOf(p.identity)] = row;
  }
  return out;
}

export { startRinging, stopRinging };

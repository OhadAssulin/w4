// Handoff: the conversation you're in and what you'd typed travel to your other
// devices, end-to-end encrypted (Olm, to-device) to your own cross-signed devices
// only, never readable by the server. The other device offers "Continue from your
// Mac" and keeps your draft, so you pick up there mid-sentence.
import { ClientEvent, type MatrixClient } from "matrix-js-sdk";
import { CryptoEvent } from "matrix-js-sdk/lib/crypto-api";
import type { ReceivedToDeviceMessage } from "matrix-js-sdk/lib/sync-accumulator";
import { Handoff, W4 } from "@w4/events";
import { create } from "zustand";
import { bridge } from "@/core/config";
import { useTimeline } from "@/stores/timeline";
import { activeRoomId, useUi } from "@/stores/ui";
import { draftToApply, sameJson } from "./sync-model";

interface HandoffState {
  /** The newest handoff from another of your devices. */
  offer: Handoff | null;
  /** When you last did something on this device (opened a conversation, typed). */
  lastActivity: number;
  dismiss: () => void;
}

const ACTIVITY_KEY = "w4.lastActivity";
const OFFER_KEY = "w4.handoff";

/** The last offer, kept on this device like drafts are: a handoff arrives once, and the app may restart before you look. */
function savedOffer(): Handoff | null {
  try {
    const parsed = Handoff.safeParse(JSON.parse(localStorage.getItem(OFFER_KEY) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function keepOffer(offer: Handoff | null): void {
  if (offer) localStorage.setItem(OFFER_KEY, JSON.stringify(offer));
  else localStorage.removeItem(OFFER_KEY);
}

export const useHandoff = create<HandoffState>((set) => ({
  offer: savedOffer(),
  // Kept on this device, so a handoff sent while the app was closed still shows when it opens.
  lastActivity: Number(localStorage.getItem(ACTIVITY_KEY)) || 0,
  dismiss: () => {
    keepOffer(null);
    set({ offer: null });
  },
}));

/** The first moments after start restore where you were: that's not you doing something. */
const STARTUP_GRACE_MS = 4000;

const DEVICE_CACHE_MS = 60_000;
let devices: { at: number; list: { userId: string; deviceId: string }[] } | null = null;
/**
 * Per room, the draft both devices last agreed on (what this one sent, or what it got).
 * Kept on this device: an incoming draft replaces yours only if you haven't changed it since.
 */
const KNOWN_KEY = "w4.handoff.known";
const known = new Map<string, string>(Object.entries((() => {
  try {
    return JSON.parse(localStorage.getItem(KNOWN_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
})()));
const remember = (roomId: string, draft: string) => {
  known.set(roomId, draft);
  localStorage.setItem(KNOWN_KEY, JSON.stringify(Object.fromEntries([...known].slice(-200))));
};
let applying = false;
let lastSent: Pick<Handoff, "roomId" | "draft"> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Your other devices that you've verified (cross-signed): the only ones that get a handoff. */
async function myOtherDevices(c: MatrixClient): Promise<{ userId: string; deviceId: string }[]> {
  if (devices && Date.now() - devices.at < DEVICE_CACHE_MS) return devices.list;
  const crypto = c.getCrypto();
  const me = c.getSafeUserId();
  const mine = c.getDeviceId();
  if (!crypto) return [];
  const all = (await crypto.getUserDeviceInfo([me], true)).get(me) ?? new Map();
  const list: { userId: string; deviceId: string }[] = [];
  for (const deviceId of all.keys()) {
    if (deviceId === mine) continue;
    const status = await crypto.getDeviceVerificationStatus(me, deviceId);
    if (status?.crossSigningVerified) list.push({ userId: me, deviceId });
  }
  devices = { at: Date.now(), list };
  return list;
}

/** The last conversation you were in (going back to the list doesn't change where you were). */
let lastRoomId: string | null = null;

function current(): Pick<Handoff, "roomId" | "draft"> {
  lastRoomId = activeRoomId(useUi.getState().view) ?? lastRoomId;
  return { roomId: lastRoomId, draft: lastRoomId ? (useTimeline.getState().drafts[lastRoomId] ?? "") : "" };
}

async function send(c: MatrixClient): Promise<void> {
  const now = current();
  if (lastSent && sameJson(now, lastSent)) return;
  const crypto = c.getCrypto();
  const targets = await myOtherDevices(c);
  if (!crypto || !targets.length || !now.roomId) return;
  const payload: Handoff = { ...now, ts: Date.now(), platform: bridge.config.platform };
  lastSent = now;
  if (now.roomId) remember(now.roomId, now.draft);
  await c.queueToDevice(await crypto.encryptToDeviceMessages(W4.HANDOFF, targets, payload as never));
}

function schedule(c: MatrixClient, ms = 1500): void {
  clearTimeout(timer);
  timer = setTimeout(() => void send(c).catch(() => undefined), ms);
}

function receive(c: MatrixClient, { message, encryptionInfo }: ReceivedToDeviceMessage): void {
  if (message.type !== W4.HANDOFF) return;
  // Only from my own devices, verified, and not this one.
  const me = c.getSafeUserId();
  if (!encryptionInfo?.senderVerified || encryptionInfo.sender !== me || message.sender !== me || encryptionInfo.senderDevice === c.getDeviceId()) return;
  const parsed = Handoff.safeParse(message.content);
  if (!parsed.success) return;
  const offer = parsed.data;
  if (offer.ts <= (useHandoff.getState().offer?.ts ?? 0)) return;
  keepOffer(offer);
  useHandoff.setState({ offer });
  if (offer.roomId) {
    const local = useTimeline.getState().drafts[offer.roomId] ?? "";
    const next = draftToApply(offer.draft, local, known.get(offer.roomId));
    remember(offer.roomId, offer.draft);
    if (next !== undefined) {
      applying = true;
      useTimeline.getState().setDraft(offer.roomId, next);
      applying = false;
    }
  }
}

/** Starts handoff; returns the stop function. */
export function startHandoff(c: MatrixClient): () => void {
  const onMessage = (m: ReceivedToDeviceMessage) => receive(c, m);
  c.on(ClientEvent.ReceivedToDeviceMessage, onMessage);
  const startedAt = Date.now();
  const touched = () => {
    if (Date.now() - startedAt < STARTUP_GRACE_MS) return;
    const now = Date.now();
    localStorage.setItem(ACTIVITY_KEY, String(now));
    useHandoff.setState({ lastActivity: now });
  };
  // A device you just signed in or verified gets handoffs from now on.
  const onDevices = () => (devices = null);
  c.on(CryptoEvent.DevicesUpdated, onDevices);
  c.on(CryptoEvent.UserTrustStatusChanged, onDevices);
  const unsubUi = useUi.subscribe((s, p) => {
    if (s.view !== p.view) {
      touched();
      schedule(c);
    }
    // Leaving the window (or the app going to the background): send now.
    if (!s.focused && p.focused) schedule(c, 0);
  });
  const unsubDrafts = useTimeline.subscribe((s, p) => {
    if (s.drafts === p.drafts || applying) return;
    const roomId = activeRoomId(useUi.getState().view) ?? lastRoomId;
    if (roomId && s.drafts[roomId] !== p.drafts[roomId]) {
      touched();
      schedule(c);
    }
  });
  schedule(c);
  return () => {
    c.off(ClientEvent.ReceivedToDeviceMessage, onMessage);
    c.off(CryptoEvent.DevicesUpdated, onDevices);
    c.off(CryptoEvent.UserTrustStatusChanged, onDevices);
    clearTimeout(timer);
    unsubUi();
    unsubDrafts();
    devices = null;
    lastSent = null;
    lastRoomId = null;
  };
}

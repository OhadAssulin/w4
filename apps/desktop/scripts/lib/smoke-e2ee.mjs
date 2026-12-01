// Quick check: two headless users exchange an encrypted message.
import { signIn, startPeer, waitFor, timeline, sendText } from "./peers.mjs";
const stamp = Date.now().toString(36);
const a = await signIn(`smoke-a-${stamp}@example.com`);
const b = await signIn(`smoke-b-${stamp}@example.com`);
const ca = await startPeer(a);
const cb = await startPeer(b);
const { room_id } = await ca.createRoom({ invite: [b.userId], initial_state: [{ type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } }] });
await waitFor(() => cb.getRoom(room_id), 20000);
await cb.joinRoom(room_id);
await waitFor(() => ca.getRoom(room_id)?.getMember(b.userId)?.membership === "join", 20000);
await sendText(ca, room_id, "hello from A (encrypted)");
const got = await waitFor(() => timeline(cb, room_id).find((e) => e.type === "m.room.message" && e.content.body?.includes("hello from A")), 30000);
const wire = cb.getRoom(room_id).getLiveTimeline().getEvents().find((e) => e.getContent().body?.includes("hello from A"));
console.log(JSON.stringify({ decrypted: got?.content.body, wireType: wire?.getWireType(), encrypted: wire?.isEncrypted() }));
ca.stopClient(); cb.stopClient();
process.exit(got ? 0 : 1);

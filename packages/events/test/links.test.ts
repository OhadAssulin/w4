import { describe, expect, it } from "vitest";
import { conversationLink, parseConversationLink, PrivacyPrefs, RoomMeta } from "../src/index.js";

describe("conversation links", () => {
  it("round-trips a room and a message, old and new room ids", () => {
    expect(parseConversationLink(conversationLink("!abc:w4.local"))).toEqual({ roomId: "!abc:w4.local" });
    expect(parseConversationLink(conversationLink("!Xy_z-9"))).toEqual({ roomId: "!Xy_z-9" });
    expect(parseConversationLink(conversationLink("!abc:w4.local", "$ev/ent+1="))).toEqual({ roomId: "!abc:w4.local", eventId: "$ev/ent+1=" });
  });

  it("reads plain matrix.to links, aliases and w4://room links", () => {
    expect(parseConversationLink("https://matrix.to/#/!abc:w4.local?via=w4.local")).toEqual({ roomId: "!abc:w4.local" });
    expect(parseConversationLink("https://matrix.to/#/#knicks:w4.local")).toEqual({ alias: "#knicks:w4.local" });
    expect(parseConversationLink("https://matrix.to/#/%23knicks%3Aw4.local/%24e1")).toEqual({ alias: "#knicks:w4.local", eventId: "$e1" });
    expect(parseConversationLink("w4://room/!abc:w4.local")).toEqual({ roomId: "!abc:w4.local" });
  });

  it("ignores people, websites and junk", () => {
    expect(parseConversationLink("https://matrix.to/#/@maya:w4.local")).toBeNull();
    expect(parseConversationLink("https://example.com/#/!abc:w4.local")).toBeNull();
    expect(parseConversationLink("https://matrix.to/#/")).toBeNull();
    expect(parseConversationLink("w4://invite/abcdef")).toBeNull();
    expect(parseConversationLink("javascript:alert(1)")).toBeNull();
  });

  it("drops an event part that isn't an event id", () => {
    expect(parseConversationLink("https://matrix.to/#/!abc:w4.local/nope")).toEqual({ roomId: "!abc:w4.local" });
  });
});

describe("shared backgrounds and privacy", () => {
  it("keeps a room's background with its presentation", () => {
    expect(RoomMeta.parse({ kind: "group", background: "dots" }).background).toBe("dots");
    expect(RoomMeta.parse({ kind: "group" }).background).toBeUndefined();
    expect(RoomMeta.safeParse({ background: "" }).success).toBe(false);
  });

  it("lets contacts add you to groups unless you turn it off", () => {
    expect(PrivacyPrefs.parse({}).contactsAddToGroups).toBe(true);
    expect(PrivacyPrefs.parse({ contactsAddToGroups: false }).contactsAddToGroups).toBe(false);
  });
});

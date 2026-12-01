import { describe, expect, it } from "vitest";
import { parseDeepLink } from "./deeplinks";

describe("parseDeepLink", () => {
  it("parses auth, invite and room links", () => {
    expect(parseDeepLink("w4://auth?code=abcdefghijklmnopqrstuv")).toEqual({ kind: "auth", code: "abcdefghijklmnopqrstuv" });
    expect(parseDeepLink("w4://invite/tok_123456")).toEqual({ kind: "invite", token: "tok_123456" });
    expect(parseDeepLink("w4://room/!abc:w4.local")).toEqual({ kind: "room", roomId: "!abc:w4.local" });
    expect(parseDeepLink("w4://room/%21abc%3Aw4.local")).toEqual({ kind: "room", roomId: "!abc:w4.local" });
    expect(parseDeepLink("w4://room/!8KWebL8DNhS1Eukn_1h6naTy8NsYguWyjur5L2oxYlg")).toEqual({ kind: "room", roomId: "!8KWebL8DNhS1Eukn_1h6naTy8NsYguWyjur5L2oxYlg" });
  });
  it("rejects anything else", () => {
    expect(parseDeepLink("https://evil.example")).toBeNull();
    expect(parseDeepLink("w4://auth?code=<script>")).toBeNull();
    expect(parseDeepLink("w4://room/not-a-room")).toBeNull();
    expect(parseDeepLink("w4://room/!bad<id>")).toBeNull();
    expect(parseDeepLink("w4://settings")).toBeNull();
  });
});

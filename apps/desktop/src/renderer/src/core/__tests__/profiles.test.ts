import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILES } from "@w4/events";
import { profileId } from "../profile-ids";
import { removeProfile } from "../room-model";

describe("profiles", () => {
  it("send a deleted profile's rooms back to Personal", () => {
    const sidebar = { pinned: [], archived: [], muted: [], folders: [], workspaces: { "!a": "work", "!b": "community" } };
    const next = removeProfile(sidebar, DEFAULT_PROFILES, "work");
    expect(next.workspaces).toEqual({ "!b": "community" });
    expect(next.profiles?.map((p) => p.id)).toEqual(["personal", "community"]);
  });

  it("get readable ids from their names", () => {
    expect(profileId("Side project!", [])).toBe("side-project");
    expect(profileId("Work", ["work"])).toMatch(/^work-[a-z0-9]{1,3}$/);
  });
});

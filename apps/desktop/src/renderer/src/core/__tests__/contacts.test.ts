import { describe, expect, it } from "vitest";
import { clampView, cropRect } from "../../components/common/ImageCropper";
import { useContacts } from "@/stores/contacts";
import { displayName, withOverride } from "../contacts";
import { agentLook, personPicture } from "../faces";

describe("your names and pictures for people", () => {
  it("are added, changed and cleared per person", () => {
    let all = withOverride({}, "@maya:w4", { name: "  Sis  " });
    expect(all).toEqual({ "@maya:w4": { name: "Sis" } });
    all = withOverride(all, "@maya:w4", { avatar: "mxc://w4/face" });
    expect(all["@maya:w4"]).toEqual({ name: "Sis", avatar: "mxc://w4/face" });
    all = withOverride(all, "@maya:w4", { name: null });
    expect(all["@maya:w4"]).toEqual({ avatar: "mxc://w4/face" });
    expect(withOverride(all, "@maya:w4", { avatar: null })).toEqual({});
  });

  it("win over their own, everywhere names and faces are drawn", () => {
    useContacts.getState().set({ "@maya:w4": { name: "Sis", avatar: "mxc://w4/mine" }, "@agent-noa:w4": { avatar: "emoji" } });
    expect(displayName("@maya:w4", "Maya Cohen")).toBe("Sis");
    expect(displayName("@ben:w4", "Ben")).toBe("Ben");
    expect(personPicture("@maya:w4", "mxc://w4/hers")).toBe("mxc://w4/mine");
    expect(personPicture("@ben:w4", "mxc://w4/his")).toBe("mxc://w4/his");
    const noa = { avatar: "🧭", color: "#eee", pictures: [{ url: "mxc://w4/portrait", label: "Portrait" }] };
    // Agents: your choice, then their first picture, then their emoji.
    expect(agentLook("@agent-noa:w4", noa)).toEqual({ kind: "emoji", emoji: "🧭", color: "#eee" });
    expect(agentLook("@agent-yael:w4", noa)).toEqual({ kind: "image", url: "mxc://w4/portrait" });
    expect(agentLook("@agent-yael:w4", { ...noa, pictures: [] })).toEqual({ kind: "emoji", emoji: "🧭", color: "#eee" });
    useContacts.getState().set({});
  });
});

describe("cropping", () => {
  it("keeps the picture covering the frame and crops what the frame shows", () => {
    // A 1000×500 picture: at zoom 1 its height fills the 260px frame.
    const v = clampView({ zoom: 1, x: 999, y: 999 }, 1000, 500);
    expect(v).toEqual({ zoom: 1, x: 40, y: 40 });
    expect(cropRect(v, 1000, 500)).toEqual({ sx: 0, sy: 0, size: 500 });
    const right = clampView({ zoom: 1, x: -9999, y: 40 }, 1000, 500);
    expect(cropRect(right, 1000, 500).sx).toBeCloseTo(500);
    // Zooming in crops a smaller square.
    expect(cropRect(clampView({ zoom: 2, x: 40, y: 40 }, 1000, 500), 1000, 500).size).toBeCloseTo(250);
  });
});

import { describe, expect, it } from "vitest";
import { splitAddress } from "./address-parts";

describe("splitAddress", () => {
  it("drops https:// and www., the site first, then the rest", () => {
    expect(splitAddress("https://www.nber.org/research/data?utm_source=chatgpt.com")).toEqual({ lead: "", host: "nber.org", rest: "/research/data?utm_source=chatgpt.com" });
  });
  it("keeps http:// (muted), a port, and nothing after a bare site", () => {
    expect(splitAddress("http://127.0.0.1:5173/")).toEqual({ lead: "http://", host: "127.0.0.1:5173", rest: "" });
  });
  it("shows the path readable, and anything that isn't a web address as it is", () => {
    expect(splitAddress("https://he.wikipedia.org/wiki/%D7%A9%D7%9C%D7%95%D7%9D").rest).toBe("/wiki/שלום");
    expect(splitAddress("about:blank")).toEqual({ lead: "", host: "", rest: "about:blank" });
  });
});

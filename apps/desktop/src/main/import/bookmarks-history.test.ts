import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { readBookmarks } from "./bookmarks";
import { countHistory, readHistory } from "./history";

const fake = await import(pathToFileURL(resolve(import.meta.dirname, "../../../scripts/lib/fake-chromium-profile.mjs")).href);
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function profile(p: Record<string, unknown>): string {
  const home = mkdtempSync(join(tmpdir(), "w4-bh-test-"));
  dirs.push(home);
  fake.makeFakeBrowserHome(home, [{ id: "arc", profiles: [{ dir: "Default", name: "Arc", ...p }] }]);
  return join(home, "Arc/User Data/Default");
}

describe("readBookmarks", () => {
  it("flattens every folder, websites only, once each; the bar's top level is onBar", () => {
    const path = profile({
      bookmarks: [
        { url: "https://github.com/", title: "GitHub", onBar: true },
        { url: "https://news.example/", title: "News" },
        { url: "https://docs.example/", title: "Docs", other: true },
        { url: "https://github.com/", title: "GitHub again", other: true },
        { url: "javascript:alert(1)", title: "Bookmarklet", onBar: true },
      ],
    });
    const list = readBookmarks(path);
    expect(list).toEqual([
      { url: "https://github.com/", title: "GitHub", onBar: true },
      { url: "https://news.example/", title: "News", onBar: false },
      { url: "https://docs.example/", title: "Docs", onBar: false },
    ]);
  });

  it("no Bookmarks file, no bookmarks", () => {
    expect(readBookmarks("/nonexistent/w4/profile")).toEqual([]);
  });
});

describe("readHistory", () => {
  it("ranks by visits and recency, websites only, not hidden, up to the limit", () => {
    const now = Date.now();
    const day = 86_400_000;
    const path = profile({
      history: [
        { url: "https://often.example/", title: "Often", visits: 200, lastVisit: now - 60 * day },
        { url: "https://recent.example/", title: "Recent", visits: 1, lastVisit: now - 1000 },
        { url: "https://rare.example/", title: "Rare", visits: 1, lastVisit: now - 90 * day },
        { url: "https://hidden.example/frame", title: "", visits: 50, lastVisit: now, hidden: true },
        { url: "chrome://settings/", title: "Settings", visits: 99, lastVisit: now },
      ],
    });
    const all = readHistory(path, 2000, now);
    expect(all.map((v) => v.url)).toEqual(["https://often.example/", "https://recent.example/", "https://rare.example/"]);
    expect(all[0]).toMatchObject({ title: "Often", visits: 200 });
    expect(Math.abs((all[1]?.lastVisit ?? 0) - (now - 1000))).toBeLessThan(2);
    expect(readHistory(path, 2, now).map((v) => v.url)).toEqual(["https://often.example/", "https://recent.example/"]);
    expect(countHistory(path)).toBe(3);
  });
});

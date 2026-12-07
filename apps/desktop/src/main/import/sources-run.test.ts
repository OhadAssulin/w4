import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import type { ImportProgress } from "../../shared/import";
import { runImport } from "./run";
import { detectBrowsers, findProfile, listProfiles } from "./sources";
import type { ImportSinks } from "./types";

const fake = await import(pathToFileURL(resolve(import.meta.dirname, "../../../scripts/lib/fake-chromium-profile.mjs")).href);
const later = Date.now() + 10 * 86_400_000;

const home = mkdtempSync(join(tmpdir(), "w4-sources-test-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));
fake.makeFakeBrowserHome(home, [
  {
    id: "chrome",
    profiles: [
      {
        dir: "Default",
        name: "Ava",
        email: "ava@example.com",
        logins: [
          { origin: "https://github.com", username: "ava", password: "gh-pass" },
          { origin: "https://bank.example", never: true },
        ],
        cookies: [{ host: ".github.com", name: "sid", value: "s1", expiresMs: later }],
        bookmarks: [{ url: "https://github.com/", title: "GitHub", onBar: true }, { url: "https://docs.example/", title: "Docs" }],
        history: [{ url: "https://github.com/ava", title: "Ava", visits: 3, lastVisit: Date.now() }],
      },
    ],
  },
  {
    id: "dia",
    profiles: [
      { dir: "Profile 1", name: "Work", logins: [{ origin: "https://jira.example", username: "ava.w", password: "w" }] },
      { dir: "Default", name: "Personal" },
    ],
  },
]);
// A browser folder without Local State is not a browser; a listed profile without a folder isn't a profile.
mkdirSync(join(home, "Arc/User Data"), { recursive: true });
writeFileSync(join(home, "Dia/User Data/Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: "Personal" }, "Profile 1": { name: "Work" }, "Profile 9": { name: "Gone" }, "../escape": { name: "x" } } } }));

function sinks() {
  const calls: Record<string, unknown[][]> = { logins: [], cookies: [], bookmarks: [], history: [] };
  const s: ImportSinks = {
    logins: async (...a) => (calls.logins!.push(a), { added: a[1].length, updated: 0, skipped: 0, never: a[2].length }),
    cookies: async (...a) => (calls.cookies!.push(a), { imported: a[1].length, skipped: 0 }),
    bookmarks: (...a) => (calls.bookmarks!.push(a), { pinned: a[1].filter((b) => b.onBar).length, indexed: a[1].length }),
    history: (...a) => (calls.history!.push(a), { imported: a[0].length }),
  };
  return { s, calls };
}

describe("detectBrowsers", () => {
  it("finds browsers with a Local State, their profiles (Default first) and what each holds", () => {
    const found = detectBrowsers(home);
    expect(found.map((b) => b.id)).toEqual(["chrome", "dia"]);
    expect(found[0]?.profiles).toEqual([{ dir: "Default", name: "Ava", email: "ava@example.com", counts: { passwords: 1, cookies: 1, bookmarks: 2, history: 1 } }]);
    expect(found[1]?.profiles.map((p) => [p.dir, p.name, p.counts.passwords])).toEqual([["Default", "Personal", 0], ["Profile 1", "Work", 1]]);
  });
  it("nothing to find without a base (not macOS)", () => {
    expect(detectBrowsers(null)).toEqual([]);
  });
  it("only profiles Local State lists and that exist, nothing outside the browser's folder", () => {
    expect(listProfiles(join(home, "Dia/User Data")).map((p) => p.dir)).toEqual(["Default", "Profile 1"]);
    expect(findProfile(home, "dia", "../escape")).toBeNull();
    expect(findProfile(home, "dia", "Profile 9")).toBeNull();
    expect(findProfile(home, "nope", "Default")).toBeNull();
    expect(findProfile(home, "dia", "Profile 1")?.path).toBe(join(home, "Dia/User Data/Profile 1"));
  });
});

describe("runImport", () => {
  it("brings each kind into its sinks, reading each browser's secret once", async () => {
    const { s, calls } = sinks();
    const asked: string[] = [];
    const progress: ImportProgress[] = [];
    const summary = await runImport(
      [
        { browser: "chrome", profileDir: "Default", target: "personal", kinds: ["passwords", "cookies", "bookmarks", "history"] },
        { browser: "dia", profileDir: "Profile 1", target: "work", kinds: ["passwords"] },
        { browser: "dia", profileDir: "Default", target: "personal", kinds: ["passwords", "bookmarks"] },
      ],
      s,
      (p) => progress.push(p),
      home,
      async (b) => (asked.push(b.id), fake.TEST_SECRET),
    );
    expect(asked).toEqual(["chrome", "dia"]);
    expect(progress.filter((p) => p.step === "keychain").map((p) => p.browser)).toEqual(["chrome", "dia"]);
    const [chrome, work, personal] = summary.items;
    expect(chrome).toMatchObject({ target: "personal", passwords: { added: 1, never: 1 }, cookies: { imported: 1 }, bookmarks: { pinned: 1, indexed: 2 }, history: { imported: 1 }, errors: [] });
    expect(work).toMatchObject({ target: "work", passwords: { added: 1 }, errors: [] });
    expect(personal?.errors).toEqual([]);
    expect(calls.logins![0]).toEqual(["personal", [expect.objectContaining({ origin: "https://github.com", username: "ava", password: "gh-pass" })], ["https://bank.example"], "chrome:Default"]);
    expect(calls.cookies![0]![1]).toEqual([expect.objectContaining({ name: "sid", value: "s1", domain: ".github.com" })]);
    expect(calls.logins![1]![3]).toBe("dia:Profile 1");
  });

  it("doesn't touch the keychain for bookmarks and history alone", async () => {
    const { s } = sinks();
    const asked: string[] = [];
    await runImport([{ browser: "chrome", profileDir: "Default", target: "personal", kinds: ["bookmarks", "history"] }], s, () => undefined, home, async (b) => (asked.push(b.id), ""));
    expect(asked).toEqual([]);
  });

  it("a declined prompt or a wrong key is reported; the rest still comes in", async () => {
    const declined = sinks();
    const all = ["passwords", "cookies", "bookmarks", "history"] as const;
    const one = { browser: "chrome", profileDir: "Default", target: "personal", kinds: [...all] };
    const r1 = await runImport([one], declined.s, () => undefined, home, async () => {
      throw new Error("macOS didn't let W4 read Chrome's passwords (the keychain prompt was declined).");
    });
    expect(r1.items[0]?.errors).toEqual(["macOS didn't let W4 read Chrome's passwords (the keychain prompt was declined)."]);
    expect(r1.items[0]).toMatchObject({ passwords: { added: 0 }, bookmarks: { indexed: 2 }, history: { imported: 1 } });
    expect(declined.calls.logins).toEqual([]);

    const wrong = sinks();
    const r2 = await runImport([one], wrong.s, () => undefined, home, async () => "not the secret");
    expect(r2.items[0]?.errors).toEqual([
      "Couldn't import passwords from Chrome (the key from the keychain doesn't fit).",
      "Couldn't import sign-ins from Chrome (the key from the keychain doesn't fit).",
    ]);
    expect(r2.items[0]?.bookmarks.indexed).toBe(2);
  });

  it("refuses profiles that aren't listed", async () => {
    const { s } = sinks();
    const r = await runImport([{ browser: "dia", profileDir: "../../Google/Chrome/Default", target: "personal", kinds: ["passwords"] }], s, () => undefined, home, async () => fake.TEST_SECRET);
    expect(r.items[0]?.errors[0]).toMatch(/isn't there any more/);
  });
});

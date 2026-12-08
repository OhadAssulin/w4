import { describe, expect, it } from "vitest";
import { escapeText, foldLine, googleCalendarUrl, parseInstant, writeIcs } from "../src/ics";

const TZ = "Asia/Jerusalem";
const NOW = Date.parse("2026-12-08T10:00:00Z");

describe("parseInstant", () => {
  it("reads local times in the zone, across DST", () => {
    expect(new Date(parseInstant("2026-12-11T18:00", TZ)!).toISOString()).toBe("2026-12-11T16:00:00.000Z");
    expect(new Date(parseInstant("2026-07-11T18:00", TZ)!).toISOString()).toBe("2026-07-11T15:00:00.000Z");
    expect(new Date(parseInstant("2026-12-11T18:00", "America/New_York")!).toISOString()).toBe("2026-12-11T23:00:00.000Z");
  });
  it("honours an explicit offset or Z", () => {
    expect(new Date(parseInstant("2026-12-11T18:00:00Z", TZ)!).toISOString()).toBe("2026-12-11T18:00:00.000Z");
    expect(new Date(parseInstant("2026-12-11T18:00+05:30", TZ)!).toISOString()).toBe("2026-12-11T12:30:00.000Z");
  });
  it("is null for what isn't a date-time", () => {
    expect(parseInstant("next week-ish", TZ)).toBeNull();
    expect(parseInstant("2026-12-11", TZ)).toBeNull();
  });
});

describe("writeIcs", () => {
  const ics = writeIcs([
    { uid: "a@w4", title: "Rome planning call", start: "2026-12-11T18:00", end: "2026-12-11T18:30", allDay: false, location: "Zoom; link", description: "From Trip to Rome", url: "https://w4.example/r" },
    { uid: "b@w4", title: "Trip", start: "2026-12-12", end: "2026-12-14", allDay: true },
    { uid: "c@w4", title: "Call", start: "2026-12-15T09:00", allDay: false },
    { uid: "d@w4", title: "Bad", start: "someday", allDay: false },
  ], { timeZone: TZ, now: NOW });
  const lines = ics.split("\r\n");

  it("is a calendar with CRLF line endings", () => {
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/\n/);
  });
  it("writes timed events in UTC, all-day events as dates with an exclusive end", () => {
    expect(lines).toContain("DTSTART:20261211T160000Z");
    expect(lines).toContain("DTEND:20261211T163000Z");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261212");
    expect(lines).toContain("DTEND;VALUE=DATE:20261215");
    expect(lines).toContain("DTSTAMP:20261208T100000Z");
  });
  it("gives an event without an end one hour, and leaves out events whose dates don't parse", () => {
    expect(lines).toContain("DTEND:20261215T080000Z");
    expect(ics).not.toContain("SUMMARY:Bad");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(3);
  });
  it("escapes text", () => {
    expect(lines).toContain("LOCATION:Zoom\\; link");
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });
});

describe("foldLine", () => {
  it("folds at 75 octets without splitting a character", () => {
    const line = `SUMMARY:${"שלום ".repeat(30)}`;
    const folded = foldLine(line).split("\r\n");
    const encoder = new TextEncoder();
    for (const part of folded) expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(folded.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
  it("leaves short lines alone", () => expect(foldLine("UID:x")).toBe("UID:x"));
});

describe("googleCalendarUrl", () => {
  it("links a timed event in UTC and an all-day one by dates", () => {
    const timed = new URL(googleCalendarUrl({ uid: "a", title: "Call", start: "2026-12-11T18:00", end: null, allDay: false, location: "Rome" }, TZ)!);
    expect(timed.searchParams.get("action")).toBe("TEMPLATE");
    expect(timed.searchParams.get("dates")).toBe("20261211T160000Z/20261211T170000Z");
    expect(timed.searchParams.get("location")).toBe("Rome");
    const day = new URL(googleCalendarUrl({ uid: "b", title: "Trip", start: "2026-12-12", allDay: true }, TZ)!);
    expect(day.searchParams.get("dates")).toBe("20261212/20261213");
  });
});

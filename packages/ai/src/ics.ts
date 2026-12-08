// Calendar files (RFC 5545) and Google Calendar links for the dates Action items finds.

export interface CalendarEvent {
  /** Stable per event, so adding it twice updates rather than duplicates. */
  uid: string;
  title: string;
  /** "2026-12-12" (all day), "2026-12-11T18:00" (local to `timeZone`), or with an offset / "Z". */
  start: string;
  end?: string | null;
  allDay: boolean;
  location?: string | null;
  description?: string | null;
  url?: string | null;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;

/** The zone's offset from UTC at an instant, in ms (Jerusalem in winter: +2 h). */
function zoneOffset(ts: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ts));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(ts / 1000) * 1000;
}

/** A wall-clock time in a zone → the instant (ms). Checked twice, so it holds across a DST change. */
export function zonedTime(y: number, mo: number, d: number, h: number, mi: number, s: number, timeZone: string): number {
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  let ts = wall - zoneOffset(wall, timeZone);
  ts = wall - zoneOffset(ts, timeZone);
  return ts;
}

/** A date-time string → the instant (ms), or null when it doesn't parse. Without an offset it's in `timeZone`. */
export function parseInstant(value: string, timeZone: string): number | null {
  const m = DATE_TIME.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((x) => Number(x ?? 0)) as [number, number, number, number, number, number];
  const zone = m[7];
  if (!zone) return zonedTime(y, mo, d, h, mi, s, timeZone);
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  if (zone === "Z") return wall;
  const sign = zone.startsWith("-") ? -1 : 1;
  const digits = zone.slice(1).replace(":", "");
  return wall - sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60_000;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 20261211T160000Z */
export function utcStamp(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** "2026-12-12" (or the date part of a date-time) → [20261212, the next day's 20261213]. */
function allDayRange(start: string, end: string | null | undefined): [string, string] | null {
  const s = DATE.exec(start.slice(0, 10));
  if (!s) return null;
  const from = Date.UTC(Number(s[1]), Number(s[2]) - 1, Number(s[3]));
  const e = end ? DATE.exec(end.slice(0, 10)) : null;
  // DTEND is exclusive: an end date given as the last day ("12–14 Dec") ends the day after it.
  const to = e ? Date.UTC(Number(e[1]), Number(e[2]) - 1, Number(e[3])) + 86_400_000 : from + 86_400_000;
  const day = (ts: number) => utcStamp(ts).slice(0, 8);
  return [day(from), day(Math.max(to, from + 86_400_000))];
}

/** A timed event's [start, end] instants; an event without an end lasts an hour. */
function timedRange(e: CalendarEvent, timeZone: string): [number, number] | null {
  const start = parseInstant(e.start, timeZone);
  if (start === null) return null;
  const end = e.end ? parseInstant(e.end, timeZone) : null;
  return [start, end !== null && end > start ? end : start + 3_600_000];
}

/** Text values escape backslashes, semicolons, commas and line breaks. */
export function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets continue on the next line after a space, never splitting a character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

function eventLines(e: CalendarEvent, timeZone: string, stamp: string): string[] {
  const lines = ["BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${stamp}`, `SUMMARY:${escapeText(e.title)}`];
  if (e.allDay) {
    const range = allDayRange(e.start, e.end);
    if (!range) return [];
    lines.push(`DTSTART;VALUE=DATE:${range[0]}`, `DTEND;VALUE=DATE:${range[1]}`);
  } else {
    const range = timedRange(e, timeZone);
    if (!range) return [];
    lines.push(`DTSTART:${utcStamp(range[0])}`, `DTEND:${utcStamp(range[1])}`);
  }
  if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
  if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
  if (e.url) lines.push(`URL:${e.url.replace(/[\r\n]/g, "")}`);
  lines.push("END:VEVENT");
  return lines;
}

/** A calendar file with these events. Times go out in UTC; events whose dates don't parse are left out. */
export function writeIcs(events: readonly CalendarEvent[], opts: { timeZone: string; now?: number }): string {
  const stamp = utcStamp(opts.now ?? Date.now());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//W4//App AI//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) lines.push(...eventLines(e, opts.timeZone, stamp));
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** A Google Calendar "add event" link, or null when the dates don't parse. */
export function googleCalendarUrl(e: CalendarEvent, timeZone: string): string | null {
  let dates: string;
  if (e.allDay) {
    const range = allDayRange(e.start, e.end);
    if (!range) return null;
    dates = `${range[0]}/${range[1]}`;
  } else {
    const range = timedRange(e, timeZone);
    if (!range) return null;
    dates = `${utcStamp(range[0])}/${utcStamp(range[1])}`;
  }
  const params = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates });
  if (e.description || e.url) params.set("details", [e.description, e.url].filter(Boolean).join("\n\n"));
  if (e.location) params.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${params}`;
}

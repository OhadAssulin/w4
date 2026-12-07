import { describe, expect, it } from "vitest";
import { metaText, withMetaSpacer } from "@/components/conversation/bubble-meta";
import { clockTime, dayLabel } from "../format";
import { assignNameColors, NAME_COLOR_COUNT, nameColor } from "../name-colors";

describe("names in a group", () => {
  it("gives everyone else a colour of their own", () => {
    const ids = Array.from({ length: NAME_COLOR_COUNT }, (_, i) => `@person${i}:w4.local`);
    const colors = assignNameColors(ids);
    expect(new Set(colors.values()).size).toBe(NAME_COLOR_COUNT);
  });

  it("the same colours on every device, whatever order the members come in", () => {
    const a = assignNameColors(["@ben:w4.local", "@ava:w4.local", "@noa-agent:w4.local"]);
    const b = assignNameColors(["@noa-agent:w4.local", "@ben:w4.local", "@ava:w4.local"]);
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
  });

  it("repeats only once every colour is taken", () => {
    const ids = Array.from({ length: NAME_COLOR_COUNT + 3 }, (_, i) => `@p${i}:w4.local`);
    const colors = [...assignNameColors(ids).values()];
    expect(new Set(colors.slice(0, NAME_COLOR_COUNT)).size).toBe(NAME_COLOR_COUNT);
  });

  it("someone who left still gets a colour", () => {
    expect(nameColor(undefined, "@gone:w4.local")).toMatch(/^color-mix\(in srgb, #[0-9a-f]{6} 82%, var\(--w4-ink\)\)$/);
  });
});

describe("dates and times, like WhatsApp", () => {
  const now = new Date(2026, 11, 7, 15, 0).getTime(); // Monday, 7 December 2026
  it("labels days: Today, Yesterday, this week's weekday, then the date", () => {
    expect(dayLabel(new Date(2026, 11, 7, 9, 0).getTime(), now)).toBe("Today");
    expect(dayLabel(new Date(2026, 11, 6, 23, 0).getTime(), now)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 11, 3, 12, 0).getTime(), now)).toBe("Thursday");
    expect(dayLabel(new Date(2026, 10, 30, 12, 0).getTime(), now)).toBe("Mon, 30 Nov");
    expect(dayLabel(new Date(2025, 4, 2, 12, 0).getTime(), now)).toBe("Fri, 2 May 2025");
  });

  it("a bubble's time is the clock time, even just sent; edited says so", () => {
    const ts = new Date(2026, 11, 7, 13, 46).getTime();
    expect(clockTime(ts)).toBe("13:46");
    expect(metaText({ ts, edited: false })).toBe("13:46");
    expect(metaText({ ts, edited: true })).toBe("Edited 13:46");
  });

  it("keeps room for the time at the end of formatted text's last paragraph", () => {
    expect(withMetaSpacer("<p>Hi</p><p>there</p>", "13:46")).toEqual({
      html: '<p>Hi</p><p>there<span aria-hidden="true" class="msg-meta-spacer">13:46</span></p>',
      inline: true,
    });
    // Inline formatting without paragraphs: right after it.
    expect(withMetaSpacer("my pick is <strong>Meshek</strong>.\n", "Edited 21:53").html).toBe('my pick is <strong>Meshek</strong>.<span aria-hidden="true" class="msg-meta-spacer">Edited 21:53</span>');
    // A list or code at the end: the time gets a line of its own instead.
    expect(withMetaSpacer("<ul><li>one</li></ul>", "13:46")).toEqual({ html: "<ul><li>one</li></ul>", inline: false });
    expect(withMetaSpacer("<p>Look:</p><pre><code>x</code></pre>\n", "13:46").inline).toBe(false);
  });
});

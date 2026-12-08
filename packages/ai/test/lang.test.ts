import { describe, expect, it } from "vitest";
import { detectScript, languageName, planTranslation, scriptOf } from "../src/lang";

describe("detectScript", () => {
  it.each([
    ["נפגשים ביום שישי ב-10 ליד המוזיאון", "hebrew"],
    ["Meeting on Friday at 10", "latin"],
    ["Встречаемся в пятницу", "cyrillic"],
    ["مرحبا بكم", "arabic"],
    ["今日は金曜日です", "kana"],
    ["我们星期五见", "han"],
    ["금요일에 만나요", "hangul"],
    ["Καλημέρα", "greek"],
  ])("%s → %s", (text, script) => expect(detectScript(text)).toBe(script));

  it("ignores links, mentions and code when telling a script", () => {
    expect(detectScript("@Dana https://example.com/meeting `npm run build` נתראה")).toBe("hebrew");
  });
  it("is null for emoji, numbers and links only", () => {
    expect(detectScript("🎉🎉 2026")).toBeNull();
    expect(detectScript("https://example.com")).toBeNull();
  });
  it("goes by the majority in mixed text", () => {
    expect(detectScript("ok אז נפגשים מחר בבוקר")).toBe("hebrew");
  });
});

describe("languages", () => {
  it("knows a language's script", () => {
    expect(scriptOf("he")).toBe("hebrew");
    expect(scriptOf("he-IL")).toBe("hebrew");
    expect(scriptOf("en-US")).toBe("latin");
    expect(scriptOf("ja")).toBe("kana");
  });
  it("names languages in English", () => {
    expect(languageName("he")).toBe("Hebrew");
    expect(languageName("pt-BR")).toBe("Brazilian Portuguese");
  });
});

describe("planTranslation", () => {
  it("Hebrew for an English reader: Translate first, into English", () => {
    expect(planTranslation("נפגשים ביום שישי", "en", [])).toEqual({ first: true, target: "en", alternate: null });
  });
  it("Hebrew for a Hebrew reader who also reads English: into English, not first", () => {
    expect(planTranslation("נפגשים ביום שישי", "he", ["en"])).toEqual({ first: false, target: "en", alternate: null });
  });
  it("English for a Hebrew reader: into Hebrew, or English if it's already Hebrew", () => {
    expect(planTranslation("See you Friday", "he", [])).toEqual({ first: true, target: "he", alternate: "en" });
    expect(planTranslation("See you Friday", "he", ["en"])).toEqual({ first: false, target: "he", alternate: "en" });
  });
  it("Latin script for an English reader who also reads Hebrew: English, or Hebrew if it's English already", () => {
    expect(planTranslation("Nos vemos el viernes", "en", ["he"])).toEqual({ first: false, target: "en", alternate: "he" });
  });
});

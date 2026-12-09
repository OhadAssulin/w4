import { describe, expect, it } from "vitest";
import { W4_APP_RUNTIME, keepPeoplesState, renderTemplate, templateDataFromState, templateDefaults, TEMPLATES } from "../index.js";

const q = (id: string, kind: string, extra: Record<string, unknown> = {}) => ({ id, label: `Question ${id}`, kind, ...extra });
const two = [{ id: "a", label: "A" }, { id: "b", label: "B" }];

describe("form template", () => {
  it("starts with nobody's answers and fills defaults", () => {
    const app = renderTemplate("form", { heading: "About you", questions: [q("pace", "choice", { options: two })] });
    expect(app.state).toMatchObject({ submissions: {}, results: {}, submitLabel: "Send", title: "Questions" });
    expect(app.summary).toBe("1 question · answer and send");
    expect(app.icon).toBe("clipboard-list");
  });

  it("refuses two questions with one id, and a choice with one option", () => {
    expect(() => renderTemplate("form", { heading: "x", questions: [q("a", "text"), q("a", "text")] })).toThrow(/Two questions have the id/);
    expect(() => renderTemplate("form", { heading: "x", questions: [q("a", "choice", { options: [two[0]] })] })).toThrow(/at least two options/);
    expect(() => renderTemplate("form", { heading: "x", questions: [q("bad id", "text")] })).toThrow(/Ids are letters/);
  });

  it("sends its answers with w4.submit, with a readable summary", () => {
    const { html } = renderTemplate("form", TEMPLATES.form.example);
    expect(html).toContain('w4.submit(values,{summary:lines.join("\\n")})');
    expect(html).toContain('w4.mine("results")');
    expect(W4_APP_RUNTIME).toContain('w4.callTool("w4_submit", args)');
  });

  it("keeps what people sent and got back when the agent changes the questions", () => {
    const data = TEMPLATES.form.example as unknown as Record<string, unknown>;
    const current = { ...templateDefaults("form", data), submissions: { "@a:w4": { values: { pace: "same" }, at: 1 } }, results: { "@a:w4": { title: "Steady" } } };
    expect(templateDataFromState("form", current)).not.toHaveProperty("submissions");
    const fresh = templateDefaults("form", { ...data, heading: "New heading" });
    const next = keepPeoplesState("form", fresh, templateDefaults("form", data), current);
    expect(next.heading).toBe("New heading");
    expect(next.submissions).toEqual(current.submissions);
    expect(next.results).toEqual(current.results);
  });
});

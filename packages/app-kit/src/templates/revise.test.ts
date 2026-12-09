import { describe, expect, it } from "vitest";
import { authorHtml, buildAppDocument, imagesOfDocument, keepPeoplesState, renderTemplate, restoreImages, templateDataFromState, templateDefaults, TEMPLATES } from "../index.js";

describe("authorHtml", () => {
  it("gives back a fragment", () => {
    const html = `<main class="app">\n  <h1>Hi</h1>\n</main>\n<script>w4.onState(() => {});</script>`;
    expect(authorHtml(buildAppDocument({ title: "A <b>", html, state: { a: 1 } }))).toBe(html);
  });

  it("gives back a full document, with or without a head", () => {
    const withHead = `<!doctype html>\n<html><head><meta name="x" content="y">\n</head><body>hi</body></html>`;
    expect(authorHtml(buildAppDocument({ title: "A", html: withHead }))).toBe(withHead);
    const noHead = `<!doctype html>\n<html lang="he"><body>hi</body></html>`;
    expect(authorHtml(buildAppDocument({ title: "A", html: noHead }))).toBe(noHead);
  });

  it("leaves documents the kit didn't build alone", () => {
    expect(authorHtml("<p>plain</p>")).toBe("<p>plain</p>");
  });
});

describe("changing a template app", () => {
  const data = TEMPLATES.shortlist.example as Record<string, unknown>;
  const rendered = renderTemplate("shortlist", data);
  const defaults = templateDefaults("shortlist", data);

  it("gets the data back from the state", () => {
    const back = templateDataFromState("shortlist", rendered.state);
    expect(back.compare).toEqual(data.compare);
    expect(back).not.toHaveProperty("likes");
    expect(renderTemplate("shortlist", back).state).toEqual(rendered.state);
  });

  it("keeps people's likes and the settings the agent didn't change", () => {
    const current = { ...rendered.state, likes: { "@ben:w4.local": { [String((data.options as { id: string }[])[0]!.id)]: true } }, budgetValue: 900 };
    const options = data.options as { id: string; price: number }[];
    const newData = { ...data, options: [...options, { ...options[0]!, id: "new-one", name: "New one" }] };
    const next = keepPeoplesState("shortlist", renderTemplate("shortlist", newData).state, defaults, current);
    expect(next.likes).toEqual(current.likes);
    expect(next.budgetValue).toBe(900);
    expect((next.options as unknown[]).length).toBe(options.length + 1);
  });

  it("takes the agent's new default when it changed that setting", () => {
    const budget = data.budget as { value: number };
    const current = { ...rendered.state, budgetValue: 900 };
    const newData = { ...data, budget: { ...budget, value: 300 } };
    expect(keepPeoplesState("shortlist", renderTemplate("shortlist", newData).state, defaults, current).budgetValue).toBe(300);
  });

  it("keeps a poll's votes", () => {
    const poll = renderTemplate("poll", TEMPLATES.poll.example);
    const current = { ...poll.state, votes: { "@ben:w4.local": "x" } };
    const back = templateDataFromState("poll", current);
    const next = keepPeoplesState("poll", renderTemplate("poll", back).state, templateDefaults("poll", back), current);
    expect(next.votes).toEqual({ "@ben:w4.local": "x" });
  });

  it("restores photos from the old document", () => {
    const html = buildAppDocument({ title: "x", html: `<script type="application/json" id="w4-images">["data:image/png;base64,AAA"]</script>\n<main></main>` });
    const images = imagesOfDocument(html);
    expect(images).toEqual(["data:image/png;base64,AAA"]);
    expect(restoreImages({ options: [{ image: "w4img:0" }, { image: "w4img:7" }] }, images)).toEqual({ options: [{ image: "data:image/png;base64,AAA" }, { image: "w4img:7" }] });
  });
});

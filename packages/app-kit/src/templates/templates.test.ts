import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TEMPLATES, TEMPLATE_NAMES, buildAppDocument, byteLength, isTemplateName, renderTemplate, templateJsonSchema } from "../index.js";
import { compactJs } from "./shared.js";

// A template's document stays well inside the SDK's inline budget (46 KB of event
// content, agent-sdk apps/cards.ts), leaving room for its state; bigger ones are
// uploaded as media instead. 38 KB since photos and the harness press joined the runtime.
const MAX_DOCUMENT_BYTES = 38 * 1024;

function scriptOf(html: string): string {
  return html.slice(html.indexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
}

describe.each(TEMPLATE_NAMES)("template %s", (name) => {
  const def = TEMPLATES[name];

  it("example validates and renders", () => {
    const app = renderTemplate(name, def.example);
    expect(app.template).toBe(name);
    expect(app.title.length).toBeGreaterThan(0);
    expect(app.summary.length).toBeGreaterThan(0);
    expect(app.html).toContain("w4.onState");
    expect(Object.keys(app.state).length).toBeGreaterThan(3);
    expect(() => new Function("w4", "document", scriptOf(app.html))).not.toThrow();
  });

  it(`full document stays under ${MAX_DOCUMENT_BYTES} bytes`, () => {
    const app = renderTemplate(name, def.example);
    const doc = buildAppDocument({ title: app.title, html: app.html, state: app.state });
    expect(byteLength(doc)).toBeLessThan(MAX_DOCUMENT_BYTES);
  });

  it("schema converts to JSON Schema with descriptions", () => {
    const schema = templateJsonSchema(name);
    expect(schema.type).toBe("object");
    expect(JSON.stringify(schema)).toContain("description");
  });

  it("rejects invalid data with a readable error", () => {
    expect(() => renderTemplate(name, { options: "nope" })).toThrow(z.ZodError);
  });

  it("body never loads anything from the network", () => {
    expect(def.body).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
  });
});

describe("registry", () => {
  it("knows its names", () => {
    expect(isTemplateName("poll")).toBe(true);
    expect(isTemplateName("nope")).toBe(false);
  });

  it("rejects network images", () => {
    const data = structuredClone(TEMPLATES.shortlist.example) as { options: Array<{ image?: string }> };
    data.options[0]!.image = "https://example.com/a.png";
    expect(() => renderTemplate("shortlist", data)).toThrow(/data: URIs/);
  });

  it("keeps photos out of the shared state (in the document instead)", () => {
    const data = structuredClone(TEMPLATES.shortlist.example) as { options: Array<{ image?: string; credit?: string }> };
    const jpeg = `data:image/jpeg;base64,${"A".repeat(90_000)}`;
    data.options[0]!.image = jpeg;
    data.options[0]!.credit = "Photo: Jane Doe, CC BY-SA 4.0, Wikimedia Commons";
    const app = renderTemplate("shortlist", data);
    const options = app.state.options as Array<{ image?: string; credit?: string }>;
    expect(options[0]!.image).toBe("w4img:0");
    expect(options[0]!.credit).toContain("Jane Doe");
    expect(JSON.stringify(app.state).length).toBeLessThan(8_000);
    expect(app.html.indexOf('id="w4-images"')).toBeLessThan(app.html.indexOf("<script>"));
    expect(app.html).toContain(jpeg);
    // The body's script reads it back.
    expect(app.html).toContain('getElementById("w4-images")');
  });

  it("fills defaults so minimal data works", () => {
    const app = renderTemplate("poll", { heading: "Pick one", options: [{ id: "a", name: "A" }, { id: "b", name: "B" }] });
    expect(app.state.votes).toEqual({});
    expect(app.state.listTitle).toBe("The shortlist");
  });
});

describe("compactJs", () => {
  it("removes whitespace without touching strings", () => {
    const out = compactJs('  var a = "x , y";\n\n  if (a === \'b c\') { a = a + 1; }\n');
    expect(out).toBe('var a="x , y";\nif(a===\'b c\'){a=a+1;}');
    expect(() => new Function(out)).not.toThrow();
  });
});

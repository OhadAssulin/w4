import { describe, expect, it } from "vitest";
import { toolActivity } from "../src/runtime/activity-labels.js";

describe("toolActivity", () => {
  it("names known tools and pulls a detail from partial input", () => {
    expect(toolActivity("web_search", '{"query":"electric guitars under $1,2')).toEqual({ label: "Searching the web", detail: "electric guitars under $1,2" });
    expect(toolActivity("create_app", '{"template":"shortlist","title":"Guitar Studio"}')).toEqual({ label: "Building an app", detail: "Guitar Studio" });
    expect(toolActivity("update_app")).toEqual({ label: "Updating the app" });
  });

  it("falls back to a readable name for other tools", () => {
    expect(toolActivity("w4_flight_search")).toEqual({ label: "Using flight search" });
  });
});

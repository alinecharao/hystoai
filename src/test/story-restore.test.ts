import { describe, expect, it } from "vitest";
import { inspectStoryExport } from "@/lib/story-restore";
const characterId = "33333333-3333-4333-8333-333333333333";
const sample = {
  schema: "hysto-story-export-v2",
  character: { id: characterId },
  story: { title: "Reencontro" },
  messages: [{ id: "test" }],
  assistant_versions: [],
  curated_notes: [],
};
describe("story restore preflight", () => {
  it("previews a v2 export as a new story and accepts v1", () => {
    expect(inspectStoryExport(sample, characterId)).toMatchObject({
      title: "Reencontro (importada)",
      counts: { messages: 1, versions: 0, notes: 0 },
    });
    expect(
      inspectStoryExport({ ...sample, schema: "hysto-story-export-v1" }, characterId).counts
        .messages,
    ).toBe(1);
  });
  it("rejects different character, missing arrays, invalid version and empty history", () => {
    expect(() => inspectStoryExport(sample, "44444444-4444-4444-8444-444444444444")).toThrow();
    for (const bad of [
      { ...sample, messages: [] },
      { ...sample, curated_notes: null },
      { ...sample, schema: "other" },
    ])
      expect(() => inspectStoryExport(bad, characterId)).toThrow();
  });
  it("limits import size and title", () => {
    expect(() =>
      inspectStoryExport({ ...sample, messages: Array(10001).fill({}) }, characterId),
    ).toThrow();
    expect(
      inspectStoryExport({ ...sample, story: { title: "A".repeat(200) } }, characterId).title
        .length,
    ).toBeLessThanOrEqual(100);
  });
});

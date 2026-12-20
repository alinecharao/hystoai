import { describe, expect, it } from "vitest";
import {
  assistantTurnOrdinals,
  indexVersionOverview,
  samePersistedRows,
  summarizeVersionRows,
} from "@/lib/chat-performance";
describe("Efficient rendering without narrative changes", () => {
  it("counts assistant turns even when older turns are outside the render window", () => {
    expect(
      assistantTurnOrdinals([
        { role: "assistant" },
        { role: "user" },
        { role: "assistant" },
        { role: "assistant" },
      ]),
    ).toEqual([1, 1, 2, 3]);
  });
  it("retains exact selected content and historical counts", () => {
    const item = {
      assistant_message_id: "a",
      version_count: 50,
      selected_id: "v",
      selected_content: "selected",
      version_ids: [],
    };
    expect(indexVersionOverview([item]).get("a")).toEqual(item);
  });
  it("summarizes the compatibility read while exposing only selected text and latest IDs", () => {
    const rows = [
      { id: "a1", assistant_message_id: "a", content: "discarded", is_selected: false },
      { id: "a2", assistant_message_id: "a", content: "chosen", is_selected: true },
      { id: "b1", assistant_message_id: "b", content: "historical", is_selected: false },
    ];
    const [a, b] = summarizeVersionRows(rows, "a");
    expect(a).toEqual({
      assistant_message_id: "a",
      version_count: 2,
      selected_id: "a2",
      selected_content: "chosen",
      version_ids: ["a1", "a2"],
    });
    expect(b).toEqual({
      assistant_message_id: "b",
      version_count: 1,
      selected_id: null,
      selected_content: null,
      version_ids: [],
    });
  });
  it("compares persisted snapshots without unsafe concatenation or ignoring roles", () => {
    const row = { id: "a", role: "user", content: "b|c:d" };
    expect(samePersistedRows([row], [{ ...row }])).toBe(true);
    expect(samePersistedRows([row], [{ ...row, role: "assistant" }])).toBe(false);
    expect(samePersistedRows([row], [{ ...row, content: "b|c" }])).toBe(false);
    expect(samePersistedRows([row], [])).toBe(false);
  });
});

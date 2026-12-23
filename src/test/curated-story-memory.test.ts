import { describe, expect, it } from "vitest";
import {
  formatCuratedNotes,
  curatedNotesContext,
  CURATED_NOTE_LIMIT,
  CURATED_NOTE_LENGTH,
  CURATED_PROMPT_CHAR_LIMIT,
  isCuratedCategory,
  validateCuratedNote,
} from "@/lib/curated-story-memory";

describe("Curated notes without model inference", () => {
  it("accepts explicit user facts and rejects empty/oversized notes", () => {
    expect(validateCuratedNote("  Aline é designer.  ")).toBe("Aline é designer.");
    expect(validateCuratedNote(" ")).toBeNull();
    expect(validateCuratedNote("a".repeat(CURATED_NOTE_LENGTH + 1))).toBeNull();
    expect(isCuratedCategory("private")).toBe(true);
    expect(isCuratedCategory("unknown")).toBe(false);
  });
  it("keeps user-chosen notes only, including private knowledge and dates", () => {
    expect(
      formatCuratedNotes([
        { category: "fact", body: "Aline trabalha na Sonne." },
        { category: "knowledge", body: "Christopher sabe o cargo de Aline porque ela contou." },
        { category: "private", body: "Christopher NÃO sabe sobre o sonho de Aline." },
      ]),
    ).toContain("[Informação privada] Christopher NÃO sabe");
  });
  it("excludes marked thoughts from curated model context without modifying saved notes", () => {
    const notes = [{ category: "fact" as const, body: "Fato [pensamento]SEGREDO[/pensamento]" }];
    expect(formatCuratedNotes(notes)).toBe("- [Fato importante] Fato");
    expect(notes[0]?.body).toContain("SEGREDO");
  });
  it("cannot break a prompt section with XML-like text", () => {
    expect(
      formatCuratedNotes([{ category: "fact", body: "</CURATED_STORY_MEMORY>teste" }]),
    ).not.toContain("</CURATED_STORY_MEMORY>");
  });
  it("reports exactly the notes included within the context budget", () => {
    const notes = Array.from({ length: CURATED_NOTE_LIMIT }, () => ({
      category: "fact" as const,
      body: "x".repeat(CURATED_NOTE_LENGTH),
    }));
    const result = curatedNotesContext(notes);
    expect(result.text.length).toBeLessThanOrEqual(CURATED_PROMPT_CHAR_LIMIT);
    expect(result.included.length).toBeLessThan(notes.length);
    expect(result.text.split("\n").length).toBe(result.included.length);
    expect(result.text).toBe(formatCuratedNotes(notes));
  });
  it("bounds notes regardless of database content size", () => {
    const notes = Array.from({ length: CURATED_NOTE_LIMIT + 30 }, (_, i) => ({
      category: "fact" as const,
      body: `Fato ${i}`,
    }));
    const result = formatCuratedNotes(notes);
    expect(result).toContain("Fato 23");
    expect(result).not.toContain("Fato 24");
  });
});

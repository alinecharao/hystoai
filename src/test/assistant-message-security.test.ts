import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  join(process.cwd(), "drizzle/migrations/0017_restrict_assistant_message_regeneration.sql"),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ");

function definitionOf(name: string) {
  const marker = `create or replace function public.${name}(`;
  const start = migration.indexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);
  const next = migration.indexOf("create or replace function public.", start + marker.length);
  return migration.slice(start, next === -1 ? undefined : next);
}

describe("assistant message generation authorization", () => {
  it("only permits a direct assistant reply during its matching active generation claim", () => {
    expect(normalized).toContain("role = 'user' and reply_to_message_id is null");
    expect(normalized).toContain("role = 'assistant' and public.hysto_assistant_insert_allowed(");

    const helper = definitionOf("hysto_assistant_insert_allowed");
    expect(helper).toContain("from public.chat_generation_claims c");
    expect(helper).toContain("c.user_message_id = p_reply_to_message_id");
    expect(helper).toContain("c.user_id = p_user_id");
    expect(helper).toContain("c.character_id = p_character_id");
    expect(helper).toContain("c.story_id = p_story_id");
    expect(helper).toContain("c.claimed_at >= now() - interval '5 minutes'");
    expect(helper).toContain("parent.role = 'user'");
  });

  it("requires a real matching user turn in every regeneration claim and save", () => {
    for (const name of [
      "claim_assistant_regeneration",
      "claim_story_regeneration",
      "finish_assistant_regeneration",
      "finish_story_regeneration",
    ]) {
      const definition = definitionOf(name);
      expect(definition).toContain(
        "join public.messages parent on parent.id = m.reply_to_message_id",
      );
      expect(definition).toContain("m.role = 'assistant'");
      expect(definition).toContain("parent.role = 'user'");
      expect(definition).toContain("parent.reply_to_message_id is null");
    }
  });
});

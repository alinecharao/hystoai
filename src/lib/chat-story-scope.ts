/** Add a story filter only for independently addressed stories.
 * Legacy reads retain their existing character and owner filters.
 */
export function scopeStory<T extends { eq(column: "story_id", value: string): T }>(
  query: T,
  storyId: string | undefined,
): T {
  return storyId === undefined ? query : query.eq("story_id", storyId);
}

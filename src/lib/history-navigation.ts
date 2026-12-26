import { historyMatchRanges } from "@/lib/chat-editor";

export const HISTORY_CONTEXT_RADIUS = 15;

export function historyContextRange(index: number) {
  return { from: Math.max(0, index - HISTORY_CONTEXT_RADIUS), to: index + HISTORY_CONTEXT_RADIUS };
}

export function historyVisibleCount(ids: readonly string[], target: string, current: number) {
  const index = ids.indexOf(target);
  return index < 0 ? null : Math.max(current, ids.length - Math.max(0, index - 5));
}

/** Highlight rendered text without modifying React's DOM or Markdown. A
 * visually marked message is still available if the browser lacks this API. */
export function markHistoryTarget(
  target: HTMLElement,
  query: string,
): { first?: Range | undefined; cleanup: () => void } {
  const registry = globalThis.CSS?.highlights;
  if (!query.trim()) return { cleanup: () => {} };
  const ranges: Range[] = [];
  for (const section of target.querySelectorAll("[data-history-text]")) {
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    const nodes: { node: Text; start: number; end: number }[] = [];
    let text = "";
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = text.length;
      text += node.textContent ?? "";
      nodes.push({ node: node as Text, start, end: text.length });
    }
    for (const match of historyMatchRanges(text, query)) {
      const start = nodes.find((node) => node.start <= match.start && node.end > match.start);
      const end = nodes.find((node) => node.start < match.end && node.end >= match.end);
      if (!start || !end) continue;
      const range = document.createRange();
      range.setStart(start.node, match.start - start.start);
      range.setEnd(end.node, match.end - end.start);
      ranges.push(range);
    }
  }
  if (!registry || typeof globalThis.Highlight !== "function")
    return { first: ranges[0], cleanup: () => {} };
  const highlight = new Highlight(...ranges);
  registry.set("hysto-history-match", highlight);
  return {
    first: ranges[0],
    cleanup: () => {
      if (registry.get("hysto-history-match") === highlight) registry.delete("hysto-history-match");
    },
  };
}

/** Find the exact persisted message inside this scroll area, never elsewhere
 * on the page. Scroll directly to the first hit, or to the message itself. */
export function scrollToHistoryMessage(scroll: HTMLElement, id: string, query: string) {
  const target = Array.from(scroll.querySelectorAll<HTMLElement>("[data-chat-message]")).find(
    (element) => element.dataset["chatMessage"] === id,
  );
  if (!target) return () => {};
  target.focus({ preventScroll: true });
  const highlight = markHistoryTarget(target, query);
  const position =
    (highlight.first?.getBoundingClientRect?.().top ?? target.getBoundingClientRect().top) -
    scroll.getBoundingClientRect().top +
    scroll.scrollTop;
  scroll.scrollTop = Math.max(0, position - Math.min(80, scroll.clientHeight / 4));
  return highlight.cleanup;
}

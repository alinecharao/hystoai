import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HistoryHighlight } from "@/components/history-highlight";
import { historyMatchRanges, historyMatches } from "@/lib/chat-editor";
import {
  historyContextRange,
  historyVisibleCount,
  markHistoryTarget,
  scrollToHistoryMessage,
} from "@/lib/history-navigation";

afterEach(cleanup);

describe("History search and jump", () => {
  it("highlights every original occurrence, ignoring case and accents", () => {
    render(<HistoryHighlight text="CiríL, Cyril e CYRIL." query="cyril" />);
    const marks = screen.getAllByText(/cyril/i, { selector: "mark" });
    expect(marks.map((mark) => mark.textContent)).toEqual(["Cyril", "CYRIL"]);
    cleanup();
    const { container } = render(
      <HistoryHighlight text={"Salão, SALÃO, sala\u0303o."} query="salao" />,
    );
    expect(Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent)).toEqual([
      "Salão",
      "SALÃO",
      "sala\u0303o",
    ]);
    expect(container.textContent).toBe("Salão, SALÃO, sala\u0303o.");
  });

  it("keeps exact original offsets for combining marks and emoji and treats special characters literally", () => {
    const text = "✦ 🐉 a\u0301 [x] a!";
    const ranges = historyMatchRanges(text, "a");
    expect(ranges.map(({ start, end }) => text.slice(start, end))).toEqual(["a\u0301", "a"]);
    expect(historyMatches(text, "[x]")).toBe(true);
    expect(historyMatchRanges(text, "[x]")).toHaveLength(1);
    expect(historyMatchRanges(text, " ")).toEqual([]);
    expect(historyMatches(text, "\u0301")).toBe(false);
  });

  it("renders text safely without interpreting HTML", () => {
    const { container } = render(<HistoryHighlight text="<img src=x> Cyril" query="Cyril" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("mark")).toHaveTextContent("Cyril");
  });

  it("expands a recent message window or requests bounded context around an older result", () => {
    const ids = Array.from({ length: 100 }, (_, i) => String(i));
    expect(historyVisibleCount(ids, "10", 15)).toBe(95);
    expect(historyVisibleCount(ids, "99", 15)).toBe(15);
    expect(historyVisibleCount(ids, "older", 15)).toBeNull();
    expect(historyContextRange(700)).toEqual({ from: 685, to: 715 });
    expect(historyContextRange(2)).toEqual({ from: 0, to: 17 });
  });

  it("scrolls to the exact message and focuses it, not a neighboring result", () => {
    const { container } = render(
      <div>
        <article data-chat-message="123" tabIndex={-1}>
          Cyril
        </article>
        <article data-chat-message="456" tabIndex={-1}>
          Cyril
        </article>
      </div>,
    );
    const scroll = container.firstElementChild as HTMLElement;
    const target = scroll.children[1] as HTMLElement;
    Object.defineProperty(scroll, "clientHeight", { value: 400 });
    vi.spyOn(scroll, "getBoundingClientRect").mockReturnValue({ top: 50 } as DOMRect);
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({ top: 850 } as DOMRect);
    const remove = scrollToHistoryMessage(scroll, "456", "Cyril");
    expect(scroll.scrollTop).toBe(720);
    expect(document.activeElement).toBe(target);
    scrollToHistoryMessage(scroll, "missing", "Cyril");
    expect(scroll.scrollTop).toBe(720);
    remove();
  });

  it("finds a range across rendered markdown nodes, not the sender heading or actions", () => {
    const { container } = render(
      <article>
        <h2>Cyril</h2>
        <div data-history-text>
          Chegamos a <em>Cyr</em>il ontem.
        </div>
        <button>Cyril</button>
      </article>,
    );
    const marked = markHistoryTarget(container.querySelector("article")!, "cyril");
    expect(marked.first?.toString()).toBe("Cyril");
    expect(marked.first?.startContainer.parentElement?.tagName).toBe("EM");
    marked.cleanup();
  });
});

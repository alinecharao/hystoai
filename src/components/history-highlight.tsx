import { Fragment } from "react";
import { historyMatchRanges } from "@/lib/chat-editor";

export function HistoryHighlight({ text, query }: { text: string; query: string }) {
  const ranges = historyMatchRanges(text, query);
  let cursor = 0;
  return (
    <>
      {ranges.map(({ start, end }) => {
        const before = text.slice(cursor, start);
        cursor = end;
        return (
          <Fragment key={start}>
            {before}
            <mark className="editorial-history-match">{text.slice(start, end)}</mark>
          </Fragment>
        );
      })}
      {text.slice(cursor)}
    </>
  );
}

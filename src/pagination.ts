import { AlphaAIError } from "./errors";
import { integerRange } from "./resources/snapshot-params";

/** A cursor-paginated page returned by the news feed endpoints. */
interface CursorPage<T> {
  results: T[];
  next_cursor: string | null;
}

/** These endpoints always send both fields, even on an empty final page. */
export function checkedPage<P extends CursorPage<unknown>>(page: P): P {
  if (
    !Array.isArray(page?.results) ||
    (page.next_cursor !== null && typeof page.next_cursor !== "string")
  ) {
    throw new AlphaAIError("Expected results and next_cursor in paginated response");
  }
  return page;
}

export interface PaginateOptions {
  /** Cursor to start from (resume a previous iteration). */
  initialCursor?: string;
  /** Stop after yielding this many items. */
  maxItems?: number;
  /** Stop after fetching this many pages. */
  maxPages?: number;
  /**
   * Treat an empty page as the end of the run. Set this for `sort: "ingested"`,
   * where an empty `results` is the ONLY reliable "caught up" signal.
   *
   * Do NOT set it for the default published mode: a page there can legitimately
   * come back empty and still have more behind it, because the keyset advances
   * by scanned rows while some are filtered out before they are emitted.
   */
  stopOnEmptyPage?: boolean;
}

/**
 * Async generator over a cursor-paginated endpoint. Calls `fetchPage` with the
 * current cursor, yields each item, then follows `next_cursor` until the run
 * ends or a `maxItems` / `maxPages` cap is reached.
 *
 * Termination in `sort: "ingested"` mode needs `stopOnEmptyPage`, because delta
 * mode has no end of feed: `next_cursor` is ALWAYS set, and a caught-up poll
 * parks the position at the GLOBAL feed head — which advances whenever any row
 * is ingested, not just one matching the caller's filter. So the cursor can
 * keep moving across empty pages, and a cursor comparison alone does not stop a
 * filtered drain; it merely raced against the ingest rate and burned rate-limit
 * budget when it lost. The `next === cursor` check remains as a backstop
 * against a server that pins its cursor for any other reason.
 */
export async function* paginate<T>(
  fetchPage: (cursor?: string) => Promise<CursorPage<T>>,
  options: PaginateOptions = {},
): AsyncGenerator<T> {
  const { maxItems, maxPages, stopOnEmptyPage } = options;
  integerRange("maxItems", maxItems, 0);
  integerRange("maxPages", maxPages, 0);
  if (maxItems === 0 || maxPages === 0) return;

  let cursor = options.initialCursor;
  const seen = new Set(cursor ? [cursor] : []);
  let items = 0;
  let pages = 0;

  while (true) {
    const { results, next_cursor: next } = await fetchPage(cursor);
    for (const item of results) {
      yield item;
      items++;
      if (maxItems !== undefined && items >= maxItems) return;
    }
    pages++;
    if (maxPages !== undefined && pages >= maxPages) return;
    if (stopOnEmptyPage && results.length === 0) return;
    if (!next || next === cursor) return;
    if (seen.has(next)) throw new AlphaAIError("Pagination cursor cycle detected");
    seen.add(next);
    cursor = next;
  }
}

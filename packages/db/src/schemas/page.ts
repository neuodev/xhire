import { z } from "zod";

/**
 * How every list is read, a page at a time, for infinite scrolling: a page of rows, then the
 * cursor its next page starts after (keyset pagination, on the list's sort key and its id, so
 * rows added or moved while scrolling never repeat or skip a page). The cursor is opaque to the
 * caller, who only hands it back: null once the list has nothing after this page.
 *   first page  → sessions({ …, after: null })      → { items: [10 rows], next: "eyJ1…" }
 *   next page   → sessions({ …, after: "eyJ1…" })   → { items: [3 rows], next: null }
 */
export type Page<T> = { items: T[]; next: string | null };

/** A cursor as the caller hands it back: opaque text, never empty. */
export const CursorSchema = z.string().min(1);

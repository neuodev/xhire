import type { z } from "zod";

import type { Page } from "@/schemas/page";

/**
 * The cursors of paged lists (schemas/page.ts): the sort keys of a page's last row, as base64
 * of their JSON, for the next page to start after. Opaque to the caller; read back through the
 * list's own strict schema, so a cursor forged or from another list is refused, not trusted.
 *   { updatedAt: 1730000000000, id: "3f…" } ⇄ "eyJ1cGRhdGVkQXQiOjE3MzAwMDAwMDAwMDAsImlkIjoiM2Yu…"
 */

/** The cursor of a row's sort keys. */
export function encodeCursor(keys: Record<string, string | number>): string {
	return btoa(JSON.stringify(keys));
}

/** A cursor's sort keys, as `schema` reads them; throws on one that is not a cursor of its list. */
export function decodeCursor<Schema extends z.ZodType>(
	schema: Schema,
	cursor: string,
): z.infer<Schema> {
	return schema.parse(JSON.parse(atob(cursor)));
}

/**
 * A page from the rows a query read: it reads one row past the page (`limit` + 1), so whether
 * there is a next page is known without counting. With that row, the page ends at `limit` and
 * its last row's keys (`keysOf`) are the next page's cursor; without it, the list ends here.
 *   limit 2, rows [a, b, c] → { items: [a, b], next: cursor of b }
 *   limit 2, rows [a, b]    → { items: [a, b], next: null }
 */
export function pageOf<Row>({
	rows,
	limit,
	keysOf,
}: {
	rows: Row[];
	limit: number;
	keysOf(row: Row): Record<string, string | number>;
}): Page<Row> {
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	if (rows.length <= limit || last === undefined) return { items, next: null };
	return { items, next: encodeCursor(keysOf(last)) };
}

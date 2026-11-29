import { safe } from "@xhire/common";
import { type RawBuilder, type SqlBool, sql } from "kysely";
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

/** A cursor that is not one of its list's: not base64, not JSON, or not its list's keys. */
export class CursorError extends Error {}

/**
 * A cursor's sort keys, as `schema` reads them; a CursorError for one that is not a cursor of its
 * list, so a caller can tell it from a failure worth retrying.
 */
export function decodeCursor<Schema extends z.ZodType>(
	schema: Schema,
	cursor: string,
): z.infer<Schema> {
	const refusal = `Not a cursor of this list: ${cursor}`;
	const json = safe(() => JSON.parse(atob(cursor)));
	if (json.errored()) throw new CursorError(refusal);
	const keys = schema.safeParse(json.unwrap());
	if (!keys.success) throw new CursorError(refusal);
	return keys.data;
}

/**
 * An order a list pages in, as the SQL expressions it sorts by, key by key, each ascending: a key
 * that sorts descending is negated (`-created_at` puts the newest first), and the last is the id,
 * so every row has one place.
 */
export type OrderKeys = readonly RawBuilder<unknown>[];

/**
 * Filters a query to the rows that come after a place in an order (OrderKeys), as a condition for
 * `.where(filterAfter(keys, values))`: those whose keys, taken together as one row value, are
 * greater than the place's values, given in the keys' order. SQLite compares row values key by key,
 * as a dictionary orders words: the first key that differs decides, and the keys after it are not
 * read.
 *   keys (kind = 'curated', -created_at, id), place (0, -900, "b"):
 *   (0, -800, "a") → after: -800 > -900, an older one
 *   (0, -900, "c") → after: only the id differs, and "c" > "b"
 *   (1, -950, "a") → after: 1 > 0, the first key decides
 */
export function filterAfter(
	keys: OrderKeys,
	values: readonly (string | number)[],
): RawBuilder<SqlBool> {
	return sql<SqlBool>`(${sql.join([...keys])}) > (${sql.join([...values])})`;
}

/**
 * Filters a query to the rows that come before a place in an order (OrderKeys), as filterAfter
 * does those after it: their keys, as one row value, are less than the place's values.
 *   keys (-created_at, id), place (-900, "b"):
 *   (-950, "a") → before: -950 < -900, a newer one
 *   (-900, "a") → before: only the id differs, and "a" < "b"
 *   (-800, "a") → not before: -800 > -900, an older one
 */
export function filterBefore(
	keys: OrderKeys,
	values: readonly (string | number)[],
): RawBuilder<SqlBool> {
	return sql<SqlBool>`(${sql.join([...keys])}) < (${sql.join([...values])})`;
}

/** Sorts a query by an order's keys (OrderKeys), key by key: `.$call(sortBy(keys))`. */
export function sortBy(keys: OrderKeys) {
	return <Query extends { orderBy(key: RawBuilder<unknown>): Query }>(query: Query): Query =>
		keys.reduce((ordered, key) => ordered.orderBy(key), query);
}

/**
 * Sorts a query by an order's keys from its end, each key descending, so the row just before a
 * place (filterBefore) comes first: `.$call(sortBackBy(keys)).limit(1)`.
 *   keys (-created_at, id) → ORDER BY -created_at DESC, id DESC
 */
export function sortBackBy(keys: OrderKeys) {
	return sortBy(keys.map((key) => sql`${key} DESC`));
}

/**
 * Cuts a page from the rows a query read: the query reads one row past the page (`limit` + 1), so
 * whether there is a next page is known without counting. With that row, the page ends at `limit`
 * and its last row's keys (`readKeys`) are the next page's cursor; without it, the list ends here.
 *   limit 2, rows [a, b, c] → { items: [a, b], next: cursor of b }
 *   limit 2, rows [a, b]    → { items: [a, b], next: null }
 */
export function cutPage<Row>({
	rows,
	limit,
	readKeys,
}: {
	/** The rows the query read, up to `limit` + 1. */
	rows: Row[];
	/** The rows a page holds. */
	limit: number;
	/** A row's sort keys, which its cursor holds. */
	readKeys(row: Row): Record<string, string | number>;
}): Page<Row> {
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	/** No row past the page (or none at all): the list ends here. */
	if (rows.length <= limit || last === undefined) return { items, next: null };
	return { items, next: encodeCursor(readKeys(last)) };
}

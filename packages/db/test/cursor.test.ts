import { describe, expect, it } from "vitest";
import { z } from "zod";

import { CursorError, decodeCursor, encodeCursor, pageOf } from "@/cursor";

/** A list sorted by a number, then an id, as the sessions are. */
const KeysSchema = z.strictObject({ at: z.number(), id: z.string() });

describe("encodeCursor and decodeCursor", () => {
	it("read back the keys they were made of", () => {
		const cursor = encodeCursor({ at: 900, id: "b" });
		expect(decodeCursor(KeysSchema, cursor)).toEqual({ at: 900, id: "b" });
	});

	it("refuse a cursor of other keys, or none at all, as a CursorError", () => {
		expect(() => decodeCursor(KeysSchema, encodeCursor({ at: 900 }))).toThrow(CursorError);
		expect(() => decodeCursor(KeysSchema, "not a cursor")).toThrow(CursorError);
		expect(() => decodeCursor(KeysSchema, btoa("{"))).toThrow(CursorError);
	});
});

describe("pageOf", () => {
	const keysOf = (row: { at: number; id: string }) => row;
	const rows = [
		{ at: 3, id: "a" },
		{ at: 2, id: "b" },
		{ at: 1, id: "c" },
	];

	it("ends the page at the limit, its last row the next page's cursor, with the row past it", () => {
		const page = pageOf({ rows, limit: 2, keysOf });
		expect(page.items).toEqual(rows.slice(0, 2));
		expect(page.next).toBe(encodeCursor({ at: 2, id: "b" }));
	});

	it("gives no cursor when no row was read past the page", () => {
		expect(pageOf({ rows, limit: 3, keysOf })).toEqual({ items: rows, next: null });
		expect(pageOf({ rows: [], limit: 3, keysOf })).toEqual({ items: [], next: null });
	});
});

import { describe, expect, it } from "vitest";

import { FiltersSchema, listHref, listParams } from "@/components/questions/curated/address";

/** The list unfiltered, on its first page. */
const NONE = { query: "", status: null, difficulty: null, topic: null, page: 1 };

describe("FiltersSchema", () => {
	it("reads every filter and the page from the address", () => {
		const filters = FiltersSchema.parse({
			query: " two ",
			status: "draft",
			difficulty: "hard",
			topic: "Hash Table",
			page: "2",
		});

		expect(filters).toEqual({
			query: "two",
			status: "draft",
			difficulty: "hard",
			topic: "Hash Table",
			page: 2,
		});
	});

	it("filters nothing for what is missing, mistyped or repeated, starting on the first page", () => {
		expect(FiltersSchema.parse({})).toEqual(NONE);
		expect(
			FiltersSchema.parse({ status: "archived", difficulty: "Hard", topic: " ", page: "0" }),
		).toEqual(NONE);
		expect(FiltersSchema.parse({ query: ["a", "b"], page: "abc" })).toEqual(NONE);
	});
});

describe("listParams", () => {
	it("keeps only the filters that filter something, and a page past the first", () => {
		expect(listParams(NONE)).toEqual({});
		expect(listParams({ ...NONE, query: "two", difficulty: "easy", page: 2 })).toEqual({
			query: "two",
			difficulty: "easy",
			page: "2",
		});
	});
});

describe("listHref", () => {
	it("is the list's address with those filters", () => {
		expect(listHref(NONE)).toBe("/admin/questions");
		expect(listHref({ ...NONE, status: "draft", topic: "Array" })).toBe(
			"/admin/questions?status=draft&topic=Array",
		);
	});
});

import { describe, expect, it } from "vitest";

import { bylineOf, namesOf, type Someone } from "@/blog/authors";

describe("bylineOf", () => {
	const sara: Someone = { name: "Sara Adel", imageUrl: "https://img.example.com/sara.jpg" };
	const omar: Someone = { name: "Omar Nabil", imageUrl: "https://img.example.com/omar.jpg" };

	it("names the authors in their order, each by their name", () => {
		const people = new Map([
			["user_2a", sara],
			["user_9f", omar],
		]);

		expect(bylineOf(["user_9f", "user_2a"], people)).toEqual([
			{ id: "user_9f", name: "Omar Nabil" },
			{ id: "user_2a", name: "Sara Adel" },
		]);
	});

	it("leaves out an author the provider no longer knows, or who never gave a name", () => {
		const people = new Map([
			["user_2a", sara],
			["user_nameless", { name: null, imageUrl: "https://img.example.com/x.jpg" }],
		]);

		expect(bylineOf(["user_gone", "user_nameless", "user_2a"], people)).toEqual([
			{ id: "user_2a", name: "Sara Adel" },
		]);
		expect(bylineOf([], people)).toEqual([]);
	});
});

describe("namesOf", () => {
	it("lists the names the way the post's language does", () => {
		expect(namesOf(["Sara Adel"], "en")).toBe("Sara Adel");
		expect(namesOf(["Sara", "Omar"], "en")).toBe("Sara and Omar");
		expect(namesOf(["Sara", "Omar", "Mona"], "en")).toBe("Sara, Omar, and Mona");
		// Arabic joins each name with "and", the letter waw (U+0648), set on the name.
		const and = String.fromCodePoint(0x0648);
		expect(namesOf(["Sara", "Omar", "Mona"], "ar")).toBe(`Sara ${and}Omar ${and}Mona`);
	});
});

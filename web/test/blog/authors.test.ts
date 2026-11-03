import { asUserId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { bylineOf, namesOf, type Someone } from "@/blog/authors";

/** The authors the tests name, and one who never gave a name, and one the provider lost. */
const USER_2A = asUserId("user_2a");
const USER_9F = asUserId("user_9f");
const NAMELESS = asUserId("user_nameless");
const GONE = asUserId("user_gone");

describe("bylineOf", () => {
	const sara: Someone = { name: "Sara Adel", imageUrl: "https://img.example.com/sara.jpg" };
	const omar: Someone = { name: "Omar Nabil", imageUrl: "https://img.example.com/omar.jpg" };

	it("names the authors in their order, each by their name", () => {
		const people = new Map([
			[USER_2A, sara],
			[USER_9F, omar],
		]);

		expect(bylineOf([USER_9F, USER_2A], people)).toEqual([
			{ id: "user_9f", name: "Omar Nabil" },
			{ id: "user_2a", name: "Sara Adel" },
		]);
	});

	it("leaves out an author the provider no longer knows, or who never gave a name", () => {
		const people = new Map([
			[USER_2A, sara],
			[NAMELESS, { name: null, imageUrl: "https://img.example.com/x.jpg" }],
		]);

		expect(bylineOf([GONE, NAMELESS, USER_2A], people)).toEqual([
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

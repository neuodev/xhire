import { describe, expect, it } from "vitest";

import { readEmpty, readView } from "@/applications/view";

describe("readView", () => {
	it("reads the columns the cookie keeps, and the list for anything else", () => {
		expect(readView("columns")).toBe("columns");
		expect(readView("list")).toBe("list");
		expect(readView(undefined)).toBe("list");
		expect(readView("board")).toBe("list");
	});
});

describe("readEmpty", () => {
	it("shows the stages holding none only when the cookie keeps them shown", () => {
		expect(readEmpty("true")).toBe(true);
		expect(readEmpty("false")).toBe(false);
		expect(readEmpty(undefined)).toBe(false);
	});
});

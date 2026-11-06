import { describe, expect, it } from "vitest";

import { readView } from "@/applications/view";

describe("readView", () => {
	it("reads the columns the cookie keeps, and the list for anything else", () => {
		expect(readView("columns")).toBe("columns");
		expect(readView("list")).toBe("list");
		expect(readView(undefined)).toBe("list");
		expect(readView("board")).toBe("list");
	});
});

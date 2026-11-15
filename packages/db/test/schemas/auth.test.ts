import { describe, expect, it } from "vitest";

import { fullName } from "@/schemas/auth";

describe("fullName", () => {
	it("joins the first and last names, either alone, and is null with neither", () => {
		expect(fullName({ firstName: "Galal", lastName: "Qassas" })).toBe("Galal Qassas");
		expect(fullName({ firstName: "Galal", lastName: null })).toBe("Galal");
		expect(fullName({ firstName: null, lastName: "Qassas" })).toBe("Qassas");
		expect(fullName({ firstName: null, lastName: null })).toBeNull();
	});
});

import { describe, expect, it } from "vitest";

import { fullName, MAX_USER_NAME_LENGTH, UserNameSchema } from "@/schemas/auth";

describe("UserNameSchema", () => {
	it("trims a name, and keeps none as none", () => {
		expect(UserNameSchema.parse(" Galal ")).toBe("Galal");
		expect(UserNameSchema.parse(null)).toBeNull();
	});

	it("refuses an empty name, or one over MAX_USER_NAME_LENGTH characters", () => {
		expect(UserNameSchema.safeParse(" ").success).toBe(false);
		expect(UserNameSchema.safeParse("G".repeat(MAX_USER_NAME_LENGTH)).success).toBe(true);
		expect(UserNameSchema.safeParse("G".repeat(MAX_USER_NAME_LENGTH + 1)).success).toBe(false);
	});
});

describe("fullName", () => {
	it("joins the first and last names, either alone, and is null with neither", () => {
		expect(fullName({ firstName: "Galal", lastName: "Qassas" })).toBe("Galal Qassas");
		expect(fullName({ firstName: "Galal", lastName: null })).toBe("Galal");
		expect(fullName({ firstName: null, lastName: "Qassas" })).toBe("Qassas");
		expect(fullName({ firstName: null, lastName: null })).toBeNull();
	});
});

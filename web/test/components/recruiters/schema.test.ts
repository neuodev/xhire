import { MAX_USER_NAME_LENGTH } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { NameFormSchema, NO_NAME } from "@/components/recruiters/schema";

/** A recruiter's name as onboarding checks it (src/components/recruiters/schema.ts). */

/** The key of each part's problem, by the part: { firstName: "firstRequired" }. */
function problemsOf(form: unknown): Record<string, string> {
	const result = NameFormSchema.safeParse(form);
	if (result.success) return {};
	return Object.fromEntries(
		result.error.issues.map((issue) => [String(issue.path.at(0)), issue.message]),
	);
}

describe("NameFormSchema", () => {
	it("trims both parts", () => {
		expect(NameFormSchema.parse({ firstName: " Galal ", lastName: "Mohamed " })).toEqual({
			firstName: "Galal",
			lastName: "Mohamed",
		});
	});

	it("asks for both parts, as the empty form has neither", () => {
		expect(problemsOf(NO_NAME)).toEqual({ firstName: "firstRequired", lastName: "lastRequired" });
		expect(problemsOf({ firstName: " ", lastName: "Mohamed" })).toEqual({
			firstName: "firstRequired",
		});
	});

	it("refuses a part over MAX_USER_NAME_LENGTH characters", () => {
		const long = "G".repeat(MAX_USER_NAME_LENGTH + 1);
		expect(problemsOf({ firstName: long, lastName: "Mohamed" })).toEqual({ firstName: "tooLong" });
		expect(problemsOf({ firstName: "Galal", lastName: long })).toEqual({ lastName: "tooLong" });
	});
});

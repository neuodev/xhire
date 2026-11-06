import { describe, expect, it } from "vitest";

import { readDisplay } from "@/components/applicants/display";

/** The display a recruiter starts with. */
const DEFAULT = {
	grouping: "stage",
	sort: "newest",
	empty: false,
	properties: ["location", "experience", "state", "salary", "applied"],
};

describe("readDisplay", () => {
	it("reads the display the cookie keeps", () => {
		const kept = { grouping: "none", sort: "salary", empty: true, properties: ["state", "time"] };

		expect(readDisplay(JSON.stringify(kept))).toEqual(kept);
	});

	it.each([
		["no cookie", undefined],
		["text that is no JSON", "{"],
		["JSON that is no display", '{"grouping":"board"}'],
	])("starts from the default for %s", (_, value) => {
		expect(readDisplay(value)).toEqual(DEFAULT);
	});
});

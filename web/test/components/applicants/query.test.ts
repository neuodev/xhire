import { newLocationId } from "@xhire/common";
import { type ApplicantFilters, NO_APPLICANT_FILTERS } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { parseFilters, toQuery } from "@/components/applicants/query";
import { isFiltered } from "@/components/common/query";

/** A place an applicant lives in. */
const CAIRO = newLocationId();

describe("parseFilters", () => {
	it("reads each filter's values, in their own order", () => {
		expect(
			parseFilters({
				stage: "assessment,analysis",
				state: ["done", "todo"],
				place: CAIRO,
				experience: "10-plus,0-2",
				salary: "20k-30k",
			}),
		).toEqual({
			stages: ["analysis", "assessment"],
			statuses: ["todo", "done"],
			places: [CAIRO],
			experience: ["0-2", "10-plus"],
			salary: ["20k-30k"],
		});
	});

	it("drops what it does not know, blanks and repeats", () => {
		expect(parseFilters({ state: "done,,invited,done", place: `${CAIRO},cairo` })).toEqual({
			...NO_APPLICANT_FILTERS,
			statuses: ["done"],
			places: [CAIRO],
		});
		expect(parseFilters({})).toEqual(NO_APPLICANT_FILTERS);
	});
});

describe("toQuery", () => {
	it("keeps each filter set as one parameter, and leaves out the empty ones", () => {
		const filters: ApplicantFilters = { ...NO_APPLICANT_FILTERS, statuses: ["todo", "done"] };

		expect(toQuery(filters)).toEqual({ state: "todo,done" });
		expect(toQuery(NO_APPLICANT_FILTERS)).toEqual({});
		expect(isFiltered(filters)).toBe(true);
		expect(isFiltered(NO_APPLICANT_FILTERS)).toBe(false);
	});
});

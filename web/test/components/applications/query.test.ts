import { application, interview } from "@test/application";
import { describe, expect, it } from "vitest";

import {
	type ApplicationFilters,
	filterApplications,
	NO_APPLICATION_FILTERS,
	parseFilters,
	toQuery,
} from "@/components/applications/query";
import { placeApplications } from "@/components/applications/standing";

/** The moment the applications are read at, in ms, before EXPIRES_AT. */
const NOW = 1_000;

/** An invitation that ran out before NOW, in ms. */
const RAN_OUT_AT = 500;

/** Still under analysis: its stage is analysis, its status in progress. */
const ANALYZING = application();

/** Invited to screening, not started: its status is to do. */
const READY = application({ screening: interview() });

/** Its screening invitation ran out: its status is expired. */
const EXPIRED = application({ screening: interview({ expiresAt: RAN_OUT_AT }) });

/** The ids these filters keep of the three applications above, in their order. */
function kept(changes: Partial<ApplicationFilters>) {
	const placed = placeApplications([ANALYZING, READY, EXPIRED], NOW);
	const filters = { ...NO_APPLICATION_FILTERS, ...changes };
	return filterApplications(placed, filters).map((each) => each.application.id);
}

describe("parseFilters", () => {
	it("reads each filter's values, in their own order", () => {
		expect(parseFilters({ stage: "technical,analysis", state: ["done", "todo"] })).toEqual({
			stages: ["analysis", "technical"],
			statuses: ["todo", "done"],
		});
	});

	it("drops what it does not know", () => {
		expect(parseFilters({ stage: "lost", state: "done,,done,evaluated" })).toEqual({
			stages: [],
			statuses: ["done"],
		});
		expect(parseFilters({})).toEqual(NO_APPLICATION_FILTERS);
	});
});

describe("toQuery", () => {
	it("holds the filters set, and nothing for none", () => {
		expect(toQuery({ stages: ["screening"], statuses: ["todo", "done"] })).toEqual({
			stage: "screening",
			state: "todo,done",
		});
		expect(toQuery(NO_APPLICATION_FILTERS)).toEqual({});
	});
});

describe("filterApplications", () => {
	it("keeps them all with no filter set", () => {
		expect(kept({})).toEqual([ANALYZING.id, READY.id, EXPIRED.id]);
	});

	it("keeps those at a stage chosen", () => {
		expect(kept({ stages: ["screening"] })).toEqual([READY.id, EXPIRED.id]);
	});

	it("keeps those with any status chosen", () => {
		expect(kept({ statuses: ["todo", "backlog"] })).toEqual([READY.id, EXPIRED.id]);
		expect(kept({ statuses: ["in-progress"] })).toEqual([ANALYZING.id]);
	});

	it("keeps only what every filter keeps", () => {
		expect(kept({ stages: ["screening"], statuses: ["todo"] })).toEqual([READY.id]);
		expect(kept({ stages: ["analysis"], statuses: ["todo"] })).toEqual([]);
	});
});

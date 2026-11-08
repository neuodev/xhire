import { newApplicationId, STAGES } from "@xhire/common";
import type { ApplicantTurn } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { neighboursOf } from "@/applications/neighbours";

/** Three applications, in the order they are read. */
const A = newApplicationId();
const B = newApplicationId();
const C = newApplicationId();

/** Each at analysis, as read. */
const ALL = [A, B, C].map((id): ApplicantTurn => ({ id, stage: "analysis" }));

describe("neighboursOf", () => {
	it("finds both sides in the middle", () => {
		expect(neighboursOf(ALL, null, B)).toEqual({ previous: A, next: C, place: 2, total: 3 });
	});

	it("has no previous at the top and no next at the bottom", () => {
		expect(neighboursOf(ALL, null, A)).toEqual({
			previous: undefined,
			next: B,
			place: 1,
			total: 3,
		});
		expect(neighboursOf(ALL, null, C)).toEqual({
			previous: B,
			next: undefined,
			place: 3,
			total: 3,
		});
	});

	it("gives null for an application the list does not hold", () => {
		expect(neighboursOf(ALL, null, newApplicationId())).toBeNull();
	});

	it("runs stage by stage when grouped, each stage in the order read", () => {
		const turns: ApplicantTurn[] = [
			{ id: A, stage: "analysis" },
			{ id: B, stage: "technical" },
			{ id: C, stage: "analysis" },
		];

		expect(neighboursOf(turns, STAGES, C)).toEqual({ previous: A, next: B, place: 2, total: 3 });
		expect(neighboursOf(turns, [...STAGES].reverse(), A)).toEqual({
			previous: B,
			next: C,
			place: 2,
			total: 3,
		});
	});
});

import { describe, expect, it } from "vitest";

import { isIdle, phaseOf } from "@/workflows/application/phase";
import { ApplicationState } from "@/workflows/application/state";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

describe("phaseOf", () => {
	it.each([
		[{ applied: false, screened: false }, "awaiting-application", true],
		[{ applied: true, screened: false }, "screening", false],
		[{ applied: true, screened: true }, "screened", true],
	])("reads %j as %s, idle: %s", (flags, phase, idle) => {
		const worked = phaseOf(ApplicationState.from({ applicationId, ...flags }));

		expect(worked).toBe(phase);
		expect(isIdle(worked)).toBe(idle);
	});
});

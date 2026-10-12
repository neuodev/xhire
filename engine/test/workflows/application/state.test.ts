import { describe, expect, it } from "vitest";

import { ApplicationState } from "@/workflows/application/state";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";

describe("ApplicationState", () => {
	it("starts a run with nothing happened", () => {
		expect(ApplicationState.initial(applicationId).toObject()).toEqual({
			applicationId,
			applied: false,
			screened: false,
		});
	});

	it("applies applied at once", () => {
		const state = ApplicationState.initial(applicationId);

		expect(state.apply({ kind: "applied" })).toBe(true);
		expect(state.applied).toBe(true);
	});

	it("rejects a second applied, changing nothing, so the candidate is not screened again", () => {
		const state = ApplicationState.initial(applicationId);
		state.apply({ kind: "applied" });
		state.markScreened();
		const before = state.toObject();

		expect(state.apply({ kind: "applied" })).toBe(false);
		expect(state.toObject()).toEqual(before);
	});

	it("hands the next run everything it knows", () => {
		const state = ApplicationState.initial(applicationId);
		state.apply({ kind: "applied" });

		expect(ApplicationState.from(state.toObject()).toObject()).toEqual(state.toObject());
	});
});

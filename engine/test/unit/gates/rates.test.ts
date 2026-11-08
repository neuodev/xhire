import { describe, expect, it } from "vitest";

import {
	DEFAULT_RATES,
	MIN_OUTCOMES_FOR_OWN_RATE,
	MIN_SHOW_RATE,
	readStageRates,
	type StageOutcomes,
} from "@/gates/rates";

/** An outcome count with nothing seen. */
const NONE = { succeeded: 0, total: 0 };

/** A job that has seen nothing yet. */
const EMPTY: StageOutcomes = {
	show: { analysis: NONE, screening: NONE, assessment: NONE, technical: NONE },
	pass: { analysis: NONE, screening: NONE, assessment: NONE },
};

describe("readStageRates", () => {
	it("starts on the defaults", () => {
		expect(readStageRates(EMPTY)).toEqual(DEFAULT_RATES);
	});

	it("keeps the default until a stage has enough outcomes", () => {
		const outcomes = {
			...EMPTY,
			pass: { ...EMPTY.pass, screening: { succeeded: 1, total: MIN_OUTCOMES_FOR_OWN_RATE - 1 } },
		};

		expect(readStageRates(outcomes).passRate.screening).toBe(DEFAULT_RATES.passRate.screening);
	});

	it("uses the job's own rate once it has enough outcomes", () => {
		const outcomes = {
			show: { ...EMPTY.show, technical: { succeeded: 9, total: 10 } },
			pass: { ...EMPTY.pass, assessment: { succeeded: 3, total: 10 } },
		};

		const rates = readStageRates(outcomes);

		expect(rates.showRate.technical).toBe(90);
		expect(rates.passRate.assessment).toBe(30);
	});

	it("rounds a job's own rate to the nearest percent", () => {
		const outcomes = {
			...EMPTY,
			pass: { ...EMPTY.pass, screening: { succeeded: 2, total: 11 } },
		};

		expect(readStageRates(outcomes).passRate.screening).toBe(18);
	});

	it("never takes a show rate below the minimum", () => {
		const outcomes = {
			...EMPTY,
			show: { ...EMPTY.show, screening: { succeeded: 2, total: 10 } },
		};

		expect(readStageRates(outcomes).showRate.screening).toBe(MIN_SHOW_RATE);
	});

	it("lets a pass rate fall to 0", () => {
		const outcomes = {
			...EMPTY,
			pass: { ...EMPTY.pass, analysis: { succeeded: 0, total: 10 } },
		};

		expect(readStageRates(outcomes).passRate.analysis).toBe(0);
	});
});

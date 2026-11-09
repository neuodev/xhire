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
	showCountByStage: { analysis: NONE, screening: NONE, assessment: NONE, technical: NONE },
	passCountByStage: { analysis: NONE, screening: NONE, assessment: NONE },
};

describe("readStageRates", () => {
	it("starts on the defaults", () => {
		expect(readStageRates(EMPTY)).toEqual(DEFAULT_RATES);
	});

	it("keeps the default until a stage has enough outcomes", () => {
		const outcomes = {
			...EMPTY,
			passCountByStage: {
				...EMPTY.passCountByStage,
				screening: { succeeded: 1, total: MIN_OUTCOMES_FOR_OWN_RATE - 1 },
			},
		};

		expect(readStageRates(outcomes).passRateByStage.screening).toBe(
			DEFAULT_RATES.passRateByStage.screening,
		);
	});

	it("uses the job's own rate once it has enough outcomes", () => {
		const outcomes = {
			showCountByStage: { ...EMPTY.showCountByStage, technical: { succeeded: 9, total: 10 } },
			passCountByStage: { ...EMPTY.passCountByStage, assessment: { succeeded: 3, total: 10 } },
		};

		const rates = readStageRates(outcomes);

		expect(rates.showRateByStage.technical).toBe(90);
		expect(rates.passRateByStage.assessment).toBe(30);
	});

	it("rounds a job's own rate to the nearest percent", () => {
		const outcomes = {
			...EMPTY,
			passCountByStage: { ...EMPTY.passCountByStage, screening: { succeeded: 2, total: 11 } },
		};

		expect(readStageRates(outcomes).passRateByStage.screening).toBe(18);
	});

	it("never takes a show rate below the minimum", () => {
		const outcomes = {
			...EMPTY,
			showCountByStage: { ...EMPTY.showCountByStage, screening: { succeeded: 2, total: 10 } },
		};

		expect(readStageRates(outcomes).showRateByStage.screening).toBe(MIN_SHOW_RATE);
	});

	it("lets a pass rate fall to 0", () => {
		const outcomes = {
			...EMPTY,
			passCountByStage: { ...EMPTY.passCountByStage, analysis: { succeeded: 0, total: 10 } },
		};

		expect(readStageRates(outcomes).passRateByStage.analysis).toBe(0);
	});
});

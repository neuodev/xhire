import { percent, type Stage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { planRound, type StageCounts } from "@/gates/places";
import { DEFAULT_RATES } from "@/gates/rates";

/** A stage with these seats, and nothing else about it yet. */
function emptyLoad(seatCount: number): StageCounts {
	return { seatCount, takenSeatCount: 0, openCount: 0, insideCount: 0, waitingCount: 0 };
}

/** A job at 100 / 30 / 15 / 5 on its first round, with 200 applicants unread. */
const FIRST_ROUND: Record<Stage, StageCounts> = {
	analysis: { ...emptyLoad(100), waitingCount: 200 },
	screening: emptyLoad(30),
	assessment: emptyLoad(15),
	technical: emptyLoad(5),
};

/** Works out a round on the default rates. */
function workOut(stages: Record<Stage, StageCounts>, rankableSubmissionCount = 0) {
	return planRound({ stages, rates: DEFAULT_RATES, rankableSubmissionCount });
}

describe("planRound", () => {
	it("works back from the last stage on a first round", () => {
		expect(workOut(FIRST_ROUND).placesByStage).toEqual({
			analysis: 34,
			screening: 15,
			assessment: 10,
			technical: 7,
		});
	});

	it("reads no more while the reads in progress use up the round", () => {
		const loads = {
			...FIRST_ROUND,
			analysis: { ...FIRST_ROUND.analysis, takenSeatCount: 34, openCount: 34 },
		};

		expect(workOut(loads).placesByStage.analysis).toBe(0);
	});

	it("reads only what the next gate is short of", () => {
		const loads = {
			...FIRST_ROUND,
			analysis: { ...FIRST_ROUND.analysis, takenSeatCount: 34 },
			screening: { ...FIRST_ROUND.screening, waitingCount: 19 },
		};

		expect(workOut(loads).placesByStage.analysis).toBe(20);
	});

	it("holds analysis while screening has no invitations left to send", () => {
		const loads = {
			...FIRST_ROUND,
			analysis: { ...FIRST_ROUND.analysis, takenSeatCount: 54 },
			screening: { ...FIRST_ROUND.screening, openCount: 15, waitingCount: 15 },
		};

		const { placesByStage } = workOut(loads);

		expect(placesByStage.screening).toBe(0);
		expect(placesByStage.analysis).toBe(0);
	});

	it("sends the smaller of what is needed and what the stage can still send", () => {
		const loads = {
			...FIRST_ROUND,
			screening: { ...FIRST_ROUND.screening, openCount: 10, insideCount: 5 },
			assessment: { ...FIRST_ROUND.assessment, waitingCount: 6 },
		};

		expect(workOut(loads).placesByStage.screening).toBe(5);
	});

	it("sends only what is needed when that is the smaller", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...FIRST_ROUND.assessment, waitingCount: 19 },
		};

		expect(workOut(loads).placesByStage.screening).toBe(3);
	});

	it("takes seats off what can be offered, and open invitations off what can be sent", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...emptyLoad(5), takenSeatCount: 3, openCount: 2 },
		};

		expect(workOut(loads).placesByStage.assessment).toBe(2);
	});

	it("sends nothing while more invitations are out than are wanted", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...emptyLoad(5), takenSeatCount: 3, openCount: 7 },
		};

		expect(workOut(loads).placesByStage.assessment).toBe(0);
	});

	it("stops every stage once technical is full", () => {
		const loads = { ...FIRST_ROUND, technical: { ...emptyLoad(5), takenSeatCount: 5 } };

		expect(workOut(loads).placesByStage).toEqual({
			analysis: 0,
			screening: 0,
			assessment: 0,
			technical: 0,
		});
	});

	it("keeps sending what it can when a job's own pass rate is 0", () => {
		const rates = {
			...DEFAULT_RATES,
			passRateByStage: { ...DEFAULT_RATES.passRateByStage, screening: percent.zero.units },
		};

		const { placesByStage } = planRound({
			stages: FIRST_ROUND,
			rates,
			rankableSubmissionCount: 0,
		});

		expect(placesByStage.screening).toBe(15);
	});

	it("evaluates as many submissions as there are seats", () => {
		const loads = { ...FIRST_ROUND, assessment: emptyLoad(5) };

		const round = workOut(loads, 7);

		expect(round.evaluationCount).toBe(5);
		expect(round.placesByStage.assessment).toBe(0);
	});

	it("evaluates only the submissions there are", () => {
		expect(workOut(FIRST_ROUND, 3).evaluationCount).toBe(3);
	});

	it("evaluates only as many as the technical gate is short of", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: emptyLoad(15),
			technical: { ...FIRST_ROUND.technical, waitingCount: 13 },
		};

		expect(workOut(loads, 7).evaluationCount).toBe(2);
	});

	it("evaluates nothing once technical is full", () => {
		const loads = { ...FIRST_ROUND, technical: { ...emptyLoad(5), takenSeatCount: 5 } };

		expect(workOut(loads, 7).evaluationCount).toBe(0);
	});

	it("evaluates nothing with no seats left", () => {
		const loads = { ...FIRST_ROUND, assessment: { ...emptyLoad(5), takenSeatCount: 5 } };

		expect(workOut(loads, 7).evaluationCount).toBe(0);
	});

	it("expects at the first gate what analysis will read", () => {
		expect(workOut(FIRST_ROUND).arrivingCountByGate.screening).toBe(19);
	});

	it("expects nothing at a gate while nobody is waiting to be sent to it", () => {
		const { arrivingCountByGate } = workOut(FIRST_ROUND);

		expect(arrivingCountByGate.assessment).toBe(0);
		expect(arrivingCountByGate.technical).toBe(0);
	});

	it("expects at each later gate only as many as there are to send", () => {
		const loads = {
			...FIRST_ROUND,
			screening: { ...FIRST_ROUND.screening, waitingCount: 30 },
			assessment: { ...FIRST_ROUND.assessment, waitingCount: 6 },
		};

		const { arrivingCountByGate } = workOut(loads);

		expect(arrivingCountByGate.assessment).toBe(6);
		expect(arrivingCountByGate.technical).toBe(2);
	});

	it("expects no more than there are applicants left to read", () => {
		const loads = { ...FIRST_ROUND, analysis: { ...FIRST_ROUND.analysis, waitingCount: 3 } };

		expect(workOut(loads).arrivingCountByGate.screening).toBe(2);
	});

	it("counts those already in the stage among the arriving", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...FIRST_ROUND.assessment, seatCount: 2, takenSeatCount: 2, insideCount: 1 },
		};

		expect(workOut(loads, 1).arrivingCountByGate.technical).toBe(2);
	});

	it("needs exactly 80 invitations, not 81, when the sum lands on a whole number", () => {
		const loads = {
			...FIRST_ROUND,
			screening: { ...emptyLoad(300), waitingCount: 0 },
			assessment: { ...emptyLoad(100), waitingCount: 0 },
		};
		const rates = {
			showRateByStage: { ...DEFAULT_RATES.showRateByStage, assessment: percent(1).units },
			passRateByStage: { ...DEFAULT_RATES.passRateByStage, assessment: percent(1).units },
		};

		const { placesByStage } = planRound({ stages: loads, rates, rankableSubmissionCount: 0 });

		expect(placesByStage.technical).toBe(7);
		expect(placesByStage.assessment).toBe(14);
		expect(placesByStage.screening).toBe(80);
	});

	it("expects a share of the open assessments to be submitted", () => {
		const loads = { ...FIRST_ROUND, assessment: { ...FIRST_ROUND.assessment, openCount: 4 } };

		expect(workOut(loads).expectedSubmissionCount).toBe(2);
	});
});

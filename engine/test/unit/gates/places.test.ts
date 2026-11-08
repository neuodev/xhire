import { percent, type Stage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { planRound, type StageState } from "@/gates/places";
import { DEFAULT_RATES } from "@/gates/rates";

/** A stage with these seats, and nothing else about it yet. */
function emptyLoad(seats: number): StageState {
	return { seats, taken: 0, open: 0, inside: 0, waiting: 0 };
}

/** A job at 100 / 30 / 15 / 5 on its first round, with 200 applicants unread. */
const FIRST_ROUND: Record<Stage, StageState> = {
	analysis: { ...emptyLoad(100), waiting: 200 },
	screening: emptyLoad(30),
	assessment: emptyLoad(15),
	technical: emptyLoad(5),
};

/** Works out a round on the default rates. */
function workOut(stages: Record<Stage, StageState>, submissions = 0) {
	return planRound({ stages, rates: DEFAULT_RATES, submissions });
}

describe("planRound", () => {
	it("works back from the last stage on a first round", () => {
		expect(workOut(FIRST_ROUND).places).toEqual({
			analysis: 34,
			screening: 15,
			assessment: 10,
			technical: 7,
		});
	});

	it("reads no more while the reads in progress use up the round", () => {
		const loads = {
			...FIRST_ROUND,
			analysis: { ...FIRST_ROUND.analysis, taken: 34, open: 34 },
		};

		expect(workOut(loads).places.analysis).toBe(0);
	});

	it("reads only what the next gate is short of", () => {
		const loads = {
			...FIRST_ROUND,
			analysis: { ...FIRST_ROUND.analysis, taken: 34 },
			screening: { ...FIRST_ROUND.screening, waiting: 19 },
		};

		expect(workOut(loads).places.analysis).toBe(20);
	});

	it("holds analysis while screening has no invitations left to send", () => {
		const loads = {
			...FIRST_ROUND,
			analysis: { ...FIRST_ROUND.analysis, taken: 54 },
			screening: { ...FIRST_ROUND.screening, open: 15, waiting: 15 },
		};

		const { places } = workOut(loads);

		expect(places.screening).toBe(0);
		expect(places.analysis).toBe(0);
	});

	it("sends the smaller of what is needed and what the stage can still send", () => {
		const loads = {
			...FIRST_ROUND,
			screening: { ...FIRST_ROUND.screening, open: 10, inside: 5 },
			assessment: { ...FIRST_ROUND.assessment, waiting: 6 },
		};

		expect(workOut(loads).places.screening).toBe(5);
	});

	it("sends only what is needed when that is the smaller", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...FIRST_ROUND.assessment, waiting: 19 },
		};

		expect(workOut(loads).places.screening).toBe(3);
	});

	it("takes seats off what can be offered, and open invitations off what can be sent", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...emptyLoad(5), taken: 3, open: 2 },
		};

		expect(workOut(loads).places.assessment).toBe(2);
	});

	it("sends nothing while more invitations are out than are wanted", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...emptyLoad(5), taken: 3, open: 7 },
		};

		expect(workOut(loads).places.assessment).toBe(0);
	});

	it("stops every stage once technical is full", () => {
		const loads = { ...FIRST_ROUND, technical: { ...emptyLoad(5), taken: 5 } };

		expect(workOut(loads).places).toEqual({
			analysis: 0,
			screening: 0,
			assessment: 0,
			technical: 0,
		});
	});

	it("keeps sending what it can when a job's own pass rate is 0", () => {
		const rates = {
			...DEFAULT_RATES,
			passRate: { ...DEFAULT_RATES.passRate, screening: percent.zero.toUnits() },
		};

		const { places } = planRound({ stages: FIRST_ROUND, rates, submissions: 0 });

		expect(places.screening).toBe(15);
	});

	it("evaluates as many submissions as there are seats", () => {
		const loads = { ...FIRST_ROUND, assessment: emptyLoad(5) };

		const round = workOut(loads, 7);

		expect(round.evaluations).toBe(5);
		expect(round.places.assessment).toBe(0);
	});

	it("evaluates only the submissions there are", () => {
		expect(workOut(FIRST_ROUND, 3).evaluations).toBe(3);
	});

	it("evaluates only as many as the technical gate is short of", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: emptyLoad(15),
			technical: { ...FIRST_ROUND.technical, waiting: 13 },
		};

		expect(workOut(loads, 7).evaluations).toBe(2);
	});

	it("evaluates nothing once technical is full", () => {
		const loads = { ...FIRST_ROUND, technical: { ...emptyLoad(5), taken: 5 } };

		expect(workOut(loads, 7).evaluations).toBe(0);
	});

	it("evaluates nothing with no seats left", () => {
		const loads = { ...FIRST_ROUND, assessment: { ...emptyLoad(5), taken: 5 } };

		expect(workOut(loads, 7).evaluations).toBe(0);
	});

	it("expects at the first gate what analysis will read", () => {
		expect(workOut(FIRST_ROUND).arriving.screening).toBe(19);
	});

	it("expects nothing at a gate while nobody is waiting to be sent to it", () => {
		const { arriving } = workOut(FIRST_ROUND);

		expect(arriving.assessment).toBe(0);
		expect(arriving.technical).toBe(0);
	});

	it("expects at each later gate only as many as there are to send", () => {
		const loads = {
			...FIRST_ROUND,
			screening: { ...FIRST_ROUND.screening, waiting: 30 },
			assessment: { ...FIRST_ROUND.assessment, waiting: 6 },
		};

		const { arriving } = workOut(loads);

		expect(arriving.assessment).toBe(6);
		expect(arriving.technical).toBe(2);
	});

	it("expects no more than there are applicants left to read", () => {
		const loads = { ...FIRST_ROUND, analysis: { ...FIRST_ROUND.analysis, waiting: 3 } };

		expect(workOut(loads).arriving.screening).toBe(2);
	});

	it("counts those already in the stage among the arriving", () => {
		const loads = {
			...FIRST_ROUND,
			assessment: { ...FIRST_ROUND.assessment, seats: 2, taken: 2, inside: 1 },
		};

		expect(workOut(loads, 1).arriving.technical).toBe(2);
	});

	it("needs exactly 80 invitations, not 81, when the sum lands on a whole number", () => {
		const loads = {
			...FIRST_ROUND,
			screening: { ...emptyLoad(300), waiting: 0 },
			assessment: { ...emptyLoad(100), waiting: 0 },
		};
		const rates = {
			showRate: { ...DEFAULT_RATES.showRate, assessment: percent(1).toUnits() },
			passRate: { ...DEFAULT_RATES.passRate, assessment: percent(1).toUnits() },
		};

		const { places } = planRound({ stages: loads, rates, submissions: 0 });

		expect(places.technical).toBe(7);
		expect(places.assessment).toBe(14);
		expect(places.screening).toBe(80);
	});

	it("expects a share of the open assessments to be submitted", () => {
		const loads = { ...FIRST_ROUND, assessment: { ...FIRST_ROUND.assessment, open: 4 } };

		expect(workOut(loads).submitting).toBe(2);
	});
});

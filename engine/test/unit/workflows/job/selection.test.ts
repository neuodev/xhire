import {
	type ApplicationId,
	egp,
	fraction,
	newApplicationId,
	points,
	type Stage,
} from "@xhire/common";
import type { ApplicationPhase } from "@xhire/workflows";
import { describe, expect, it } from "vitest";

import { MAX_WAIT_MS } from "@/gates/choose";
import { decideRound, type RoundFacts } from "@/workflows/job/selection";

/** The moment these rounds are decided at, in ms since the epoch. */
const NOW = 1_000_000_000_000;

/** Nothing charged yet. */
const NONE_CHARGED = { analysis: 0, screening: 0, assessment: 0, technical: 0 };

/** Seats 100 / 30 / 15 / 5, whatever the funds. */
const CAPS = { analysis: 100, screening: 30, assessment: 15, technical: 5 };

const ANALYZED: ApplicationPhase = { name: "analysis", sub: "analyzed" };
const SCREENED: ApplicationPhase = { name: "screening", sub: "evaluated" };
const SUBMITTED: ApplicationPhase = { name: "assessment", sub: "submitted" };
const EVALUATED: ApplicationPhase = { name: "assessment", sub: "evaluated" };

const READING: ApplicationPhase = { name: "analysis", sub: "reading" };
const SUMMARIZING: ApplicationPhase = { name: "analysis", sub: "summarizing" };

/** Analysis seats enough that the next stage's demand, not its own share, limits it. */
const ROOMY_ANALYSIS = { ...CAPS, analysis: 300 };

/** This many applications, all at this phase. */
function manyAt(length: number, phase: ApplicationPhase): RoundFacts["phaseByReleasedApplication"] {
	const phases: Record<ApplicationId, ApplicationPhase> = {};
	for (const _ of Array.from({ length })) phases[newApplicationId()] = phase;
	return phases;
}

/** A saved score for this stage. */
function score({
	applicationId,
	stage,
	value = 80,
	flags = [],
	createdAt = NOW,
}: {
	applicationId: ApplicationId;
	stage: Stage;
	value?: number | null;
	flags?: RoundFacts["scores"][number]["flags"];
	createdAt?: number;
}): RoundFacts["scores"][number] {
	return {
		applicationId,
		stage,
		version: 1,
		score: value === null ? null : points(value).units,
		confidence: fraction(1).units,
		parts: [],
		flags,
		createdAt,
	};
}

/** The facts of a round, with nothing in them unless a test says so. */
function facts(overrides: Partial<RoundFacts>): RoundFacts {
	return {
		phaseByReleasedApplication: {},
		unreleasedCount: 0,
		capByStage: CAPS,
		chargedCountByStage: NONE_CHARGED,
		funds: egp.zero.units,
		scores: [],
		now: NOW,
		...overrides,
	};
}

describe("decideRound", () => {
	it("reads a third of the first stage's seats on a first round, unread waiting", () => {
		expect(decideRound(facts({ unreleasedCount: 40 }))).toEqual({
			releaseCount: 34,
			advances: [],
			wakeAt: null,
		});
	});

	it("reads no more than there are unread", () => {
		expect(decideRound(facts({ unreleasedCount: 3 })).releaseCount).toBe(3);
	});

	it("reads nobody when the job can afford no seats", () => {
		const capByStage = { analysis: null, screening: null, assessment: null, technical: null };

		expect(decideRound(facts({ unreleasedCount: 40, capByStage })).releaseCount).toBe(0);
	});

	it("counts reads in progress as open, summaries included, so it does not read past what it offers", () => {
		const phaseByReleasedApplication = { ...manyAt(17, READING), ...manyAt(17, SUMMARIZING) };

		expect(
			decideRound(facts({ unreleasedCount: 40, phaseByReleasedApplication })).releaseCount,
		).toBe(0);
	});

	it("advances the best at a gate with enough to choose from", () => {
		const best = newApplicationId();
		const other = newApplicationId();

		const decision = decideRound(
			facts({
				phaseByReleasedApplication: { [best]: ANALYZED, [other]: ANALYZED },
				scores: [
					score({ applicationId: best, stage: "analysis", value: 90 }),
					score({ applicationId: other, stage: "analysis", value: 70 }),
				],
			}),
		);

		expect(decision.advances).toEqual(
			expect.arrayContaining([
				{ applicationId: best, from: ANALYZED, to: { name: "screening", sub: "inviting" } },
			]),
		);
	});

	it("moves each crossing to where it leads", () => {
		const screened = newApplicationId();
		const submitted = newApplicationId();
		const evaluated = newApplicationId();
		const results = (applicationId: ApplicationId, stages: Stage[]) =>
			stages.map((stage) => score({ applicationId, stage }));

		const { advances } = decideRound(
			facts({
				phaseByReleasedApplication: {
					[screened]: SCREENED,
					[submitted]: SUBMITTED,
					[evaluated]: EVALUATED,
				},
				scores: [
					...results(screened, ["analysis", "screening"]),
					...results(submitted, ["analysis", "screening"]),
					...results(evaluated, ["analysis", "screening"]),
					score({ applicationId: evaluated, stage: "assessment", createdAt: NOW - MAX_WAIT_MS }),
				],
			}),
		);

		expect(advances).toEqual(
			expect.arrayContaining([
				{ applicationId: screened, from: SCREENED, to: { name: "assessment", sub: "inviting" } },
				{ applicationId: submitted, from: SUBMITTED, to: { name: "assessment", sub: "holding" } },
				{ applicationId: evaluated, from: EVALUATED, to: { name: "technical", sub: "inviting" } },
			]),
		);
	});

	it("keeps one scored under the floor at the gate", () => {
		const low = newApplicationId();

		const decision = decideRound(
			facts({
				phaseByReleasedApplication: { [low]: ANALYZED },
				scores: [score({ applicationId: low, stage: "analysis", value: 39 })],
			}),
		);

		expect(decision.advances).toEqual([]);
	});

	it("keeps one with no score for the stage before the gate", () => {
		const unscored = newApplicationId();
		const missingLatest = newApplicationId();

		const decision = decideRound(
			facts({
				phaseByReleasedApplication: { [unscored]: ANALYZED, [missingLatest]: SCREENED },
				scores: [score({ applicationId: missingLatest, stage: "analysis" })],
			}),
		);

		expect(decision.advances).toEqual([]);
	});

	it.each([
		{ name: "analysis", sub: "flagged" },
		{ name: "analysis", sub: "unread" },
		{ name: "screening", sub: "dormant" },
		{ name: "screening", sub: "uninvited" },
		{ name: "screening", sub: "abandoned" },
		{ name: "screening", sub: "completed" },
		{ name: "assessment", sub: "dormant" },
		{ name: "technical", sub: "evaluated" },
	] satisfies ApplicationPhase[])("leaves one at $name, $sub where it is", (phase) => {
		const applicationId = newApplicationId();

		const decision = decideRound(
			facts({
				phaseByReleasedApplication: { [applicationId]: phase },
				scores: [score({ applicationId, stage: "analysis" })],
			}),
		);

		expect(decision.advances).toEqual([]);
	});

	it("wakes when the first kept for more to choose from has waited long enough", () => {
		const earlier = newApplicationId();
		const later = newApplicationId();

		const decision = decideRound(
			facts({
				phaseByReleasedApplication: {
					...manyAt(20, READING),
					[earlier]: ANALYZED,
					[later]: ANALYZED,
				},
				unreleasedCount: 40,
				scores: [
					score({ applicationId: earlier, stage: "analysis", createdAt: NOW - 1 }),
					score({ applicationId: later, stage: "analysis", createdAt: NOW }),
				],
			}),
		);

		expect(decision.advances).toEqual([]);
		expect(decision.wakeAt).toBe(NOW - 1 + MAX_WAIT_MS);
	});

	it("chooses once someone has waited long enough, whoever is still arriving", () => {
		const waited = newApplicationId();

		const decision = decideRound(
			facts({
				phaseByReleasedApplication: { ...manyAt(20, READING), [waited]: ANALYZED },
				unreleasedCount: 40,
				scores: [score({ applicationId: waited, stage: "analysis", createdAt: NOW - MAX_WAIT_MS })],
			}),
		);

		expect(decision.advances.map(({ applicationId }) => applicationId)).toEqual([waited]);
		expect(decision.wakeAt).toBeNull();
	});

	it("uses the seats already taken, inviting nobody to a stage that is full", () => {
		const applicationId = newApplicationId();
		const decision = decideRound(
			facts({
				phaseByReleasedApplication: { [applicationId]: EVALUATED },
				chargedCountByStage: { ...NONE_CHARGED, technical: CAPS.technical },
				scores: [
					score({ applicationId, stage: "analysis" }),
					score({ applicationId, stage: "screening" }),
					score({ applicationId, stage: "assessment" }),
				],
			}),
		);

		expect(decision.advances).toEqual([]);
	});

	it("reads by the default rates until a stage has enough outcomes", () => {
		/** Screening sends 15, so wants 30 from analysis: 30 / 55% = 55. */
		expect(
			decideRound(facts({ unreleasedCount: 500, capByStage: ROOMY_ANALYSIS })).releaseCount,
		).toBe(55);
	});

	it("uses the job's own show rate once a stage has enough outcomes", () => {
		/** All 10 got past screening: it sends 10 / 100% = 10, so wants 20: 20 / 55% = 37. */
		const phaseByReleasedApplication = manyAt(10, { name: "assessment", sub: "dormant" });

		expect(
			decideRound(
				facts({ unreleasedCount: 500, capByStage: ROOMY_ANALYSIS, phaseByReleasedApplication }),
			).releaseCount,
		).toBe(37);
	});

	it("counts a stage's passes by the next gate's own rule", () => {
		/** 5 of 10 clear the floor: 50%, so 30 / 50% = 60. */
		const scored = (value: number) =>
			Array.from({ length: 5 }, () =>
				score({ applicationId: newApplicationId(), stage: "analysis", value }),
			);
		const scores = [...scored(90), ...scored(10)];

		expect(
			decideRound(facts({ unreleasedCount: 500, capByStage: ROOMY_ANALYSIS, scores })).releaseCount,
		).toBe(60);
	});
});

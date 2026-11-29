import { submissionSummary } from "@test/assessments";
import { newApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import type { Analysis, GithubActivity, LinkedinReport } from "@/schemas/analyses";
import type { AssessmentReport } from "@/schemas/assessments";
import {
	type InterviewRecord,
	readOverview,
	reportOf,
	type StageRecords,
} from "@/schemas/overview";

/** Whose analyses these are. */
const APPLICATION = newApplicationId();

/** Nothing reached yet, with `changes` on top. */
function records(changes: Partial<StageRecords> = {}): StageRecords {
	return {
		analyses: [],
		score: null,
		screening: null,
		technical: null,
		submission: null,
		report: null,
		title: null,
		...changes,
	};
}

/** A LinkedIn read first, finding `flags`. */
function linkedin(flags: LinkedinReport["flags"]): Analysis {
	return {
		applicationId: APPLICATION,
		version: 1,
		createdAt: 1_000,
		source: "linkedin",
		report: { skipped: null, flags, recommendations: [], answers: {}, prompt: null },
	};
}

/** Weekly activity on GitHub. */
const WEEKLY: GithubActivity = { level: "weekly", activeDays: 1, contributions: 1 };

/** A GitHub read last, with its activity, or null when it had none to read. */
function github(activity: GithubActivity | null): Analysis {
	return {
		applicationId: APPLICATION,
		version: 1,
		createdAt: 2_000,
		source: "github",
		report: {
			skipped: null,
			activity: activity === null ? null : { year: activity, halfYear: activity },
			pick: null,
			repositories: [],
			openSource: null,
		},
	};
}

/** A gap LinkedIn found. */
const GAP: LinkedinReport["flags"][number] = {
	flag: "gap",
	details: { from: "2021-04", to: "2022-01", months: 9 },
};

/** An interview that began and ended: 2 of its 3 questions done. */
const HELD: InterviewRecord = {
	interview: { invitedAt: 100, startedAt: 200, endedAt: 300 },
	sections: [
		{ questions: [{ status: "done" }, { status: "skipped" }] },
		{ questions: [{ status: "done" }] },
	],
	notes: ["one", "two", "three", "four"],
	talkedMs: 872_000,
};

describe("readOverview", () => {
	it("says nothing of stages not reached", () => {
		const overview = readOverview(records());
		expect(overview.flags).toEqual([]);
		expect(overview.steps.analysis).toEqual({ at: null, facts: [] });
		expect(overview.steps.screening).toEqual({ at: null, facts: [] });
		expect(overview.steps.assessment).toEqual({ at: null, facts: [] });
	});

	it("dates the analysis by its latest source, with its flags and GitHub activity", () => {
		const overview = readOverview(records({ analyses: [linkedin([GAP]), github(WEEKLY)] }));
		expect(overview.steps.analysis).toEqual({
			at: 2_000,
			facts: [
				{ kind: "flags", count: 1 },
				{ kind: "activity", level: "weekly" },
			],
		});
	});

	it("leads with the seniority the CV shows, and without an answer has none", () => {
		const read = (answers: Record<string, Record<string, number>>) =>
			readOverview(
				records({
					analyses: [
						{
							applicationId: APPLICATION,
							version: 1,
							createdAt: 1_000,
							source: "cv",
							report: { skipped: null, answers, prompt: null },
						},
					],
				}),
			).steps.analysis.facts;
		expect(read({ seniority: { senior: 0.7, mid: 0.3 } })).toEqual([
			{ kind: "seniority", level: "senior" },
		]);
		expect(read({})).toEqual([]);
	});

	it("leaves out flags and activity an analysis does not have", () => {
		const overview = readOverview(records({ analyses: [github(null)] }));
		expect(overview.steps.analysis).toEqual({ at: 2_000, facts: [] });
	});

	it("links LinkedIn's flags to LinkedIn", () => {
		const [flag] = readOverview(records({ analyses: [linkedin([GAP])] })).flags;
		expect(flag).toEqual({
			kind: "gap",
			details: GAP.details,
			found: { tab: "analysis", view: "linkedin" },
		});
	});

	it("links the score's flags to their source", () => {
		const score: StageRecords["score"] = { flags: ["empty-github", "empty-linkedin"] };
		const flags = readOverview(records({ score })).flags;
		expect(flags.map((flag) => [flag.kind, flag.found.view])).toEqual([
			["empty-github", "github"],
			["empty-linkedin", "linkedin"],
		]);
	});

	it("says an empty LinkedIn once", () => {
		const analyses = [linkedin([{ flag: "empty-profile", details: {} }])];
		const flags = readOverview(records({ analyses, score: { flags: ["empty-linkedin"] } })).flags;
		expect(flags.map((flag) => flag.kind)).toEqual(["empty-profile"]);
	});

	it("reads an interview that ended", () => {
		expect(readOverview(records({ screening: HELD })).steps.screening).toEqual({
			at: 300,
			facts: [
				{ kind: "length", seconds: 872 },
				{ kind: "questions", done: 2, total: 3 },
				{ kind: "notes", count: 4 },
			],
		});
	});

	it("leaves out notes an interview does not have", () => {
		const facts = readOverview(records({ technical: { ...HELD, notes: [] } })).steps.technical
			.facts;
		expect(facts.map((fact) => fact.kind)).toEqual(["length", "questions"]);
	});

	it("dates an interview not begun by its invitation, without facts", () => {
		const interview = { invitedAt: 100, startedAt: null, endedAt: null };
		expect(readOverview(records({ screening: { ...HELD, interview } })).steps.screening).toEqual({
			at: 100,
			facts: [],
		});
	});

	it("dates an assessment assigned by that, named by its title", () => {
		const overview = readOverview(
			records({ submission: { assignedAt: 500, submittedAt: null }, title: "Rate limiter" }),
		);
		expect(overview.steps.assessment).toEqual({
			at: 500,
			facts: [{ kind: "title", title: "Rate limiter" }],
		});
	});

	it("counts the checks met by their likeliest answers", () => {
		const report = {
			rubric: ["a", "b", "c"],
			answers: {
				"rubric-1": { met: 0.8, "partly-met": 0.2 },
				"rubric-2": { met: 0.1, "not-met": 0.9 },
			},
			secrets: [],
		};
		const overview = readOverview(
			records({ submission: { assignedAt: 500, submittedAt: 600 }, report }),
		);
		expect(overview.steps.assessment).toEqual({
			at: 600,
			facts: [{ kind: "checks", met: 1, total: 3 }],
		});
	});

	it("has no checks for an assessment without a rubric", () => {
		const report = { rubric: [], answers: {}, secrets: [] };
		const overview = readOverview(
			records({ submission: { assignedAt: 500, submittedAt: 600 }, report }),
		);
		expect(overview.steps.assessment.facts).toEqual([]);
	});

	it("reads the overview's report from an evaluation, with its tree's secrets", () => {
		const report = {
			skipped: null,
			rubric: ["Rate-limits per key"],
			summary: submissionSummary([".env"]),
			answers: { "rubric-1": { met: 1 } },
			prompt: null,
		};
		const evaluation = { applicationId: APPLICATION, version: 1, report, createdAt: 1 };
		expect(reportOf(evaluation)).toEqual({ ...report, secrets: [".env"] });
	});

	it("reads no report before the evaluation, or from one skipped", () => {
		const report: AssessmentReport = {
			skipped: "unreadable",
			rubric: [],
			summary: null,
			answers: {},
			prompt: null,
		};
		expect(reportOf(null)).toBeNull();
		expect(reportOf({ applicationId: APPLICATION, version: 1, report, createdAt: 1 })).toBeNull();
	});

	it("flags each committed secret by its path, on the code", () => {
		const report = { rubric: [], answers: {}, secrets: [".env.production"] };
		expect(readOverview(records({ report })).flags).toEqual([
			{
				kind: "committed-secret",
				details: { path: ".env.production" },
				found: { tab: "assessment", view: "code" },
			},
		]);
	});
});

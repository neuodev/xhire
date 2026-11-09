import { application } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Evaluations } from "@/models/assessments/evaluations";
import type { AssessmentEvaluation, AssessmentReport } from "@/schemas/assessments";

const evaluations = new Evaluations();

/** A rate limiter that meets its one check, with a README, one test and two commits. */
function evaluated(applicationId: ApplicationId): AssessmentEvaluation {
	const report: AssessmentReport = {
		skipped: null,
		rubric: ["Returns 429 past the limit"],
		summary: {
			tree: {
				files: 3,
				sourceFiles: 1,
				testFiles: 1,
				docsFiles: 1,
				ci: [],
				secrets: [],
				dependencyUpdates: false,
				securityPolicy: false,
				truncated: false,
			},
			files: { read: 3, unread: 0 },
			commits: { total: 2, conventional: { level: "too-few", commits: 2, conventional: 2 } },
			pullRequests: { total: 0, merged: 0 },
			issues: { total: 0, closed: 0 },
		},
		answers: { "rubric-1": { met: 0.9, "partly-met": 0.1 }, security: { basic: 1 } },
		prompt: `applications/${applicationId}/assessment/prompts/evaluation/prompt.txt`,
	};
	return { applicationId, version: 1, report, createdAt: 1 };
}

describe("Evaluations", () => {
	it("saves what evaluating the submission found, and reads it back", async () => {
		const { applicationId } = await application();

		await evaluations.save(evaluated(applicationId));

		expect(await evaluations.readEvaluation(applicationId)).toEqual(evaluated(applicationId));
	});

	it("replaces an earlier evaluation with one that read nothing", async () => {
		const { applicationId } = await application();
		await evaluations.save(evaluated(applicationId));

		const skipped: AssessmentEvaluation = {
			applicationId,
			version: 2,
			report: { skipped: "unreadable", rubric: [], summary: null, answers: {}, prompt: null },
			createdAt: 2,
		};
		await evaluations.save(skipped);

		expect(await evaluations.readEvaluation(applicationId)).toEqual(skipped);
	});

	it("gives null before the submission is evaluated", async () => {
		const { applicationId } = await application();

		expect(await evaluations.readEvaluation(applicationId)).toBeNull();
	});
});

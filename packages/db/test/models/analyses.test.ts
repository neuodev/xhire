import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Analyses } from "@/models/analyses";
import { Applications } from "@/models/applications";
import {
	type Analysis,
	AnalysisSchema,
	type CvReport,
	type GithubReport,
	type LinkedinReport,
} from "@/schemas/analyses";

/** The model under test. */
const analyses = new Analyses();

/** What makes the applications analysed. */
const applications = new Applications();

/** A LinkedIn read, with one recommendation, a gap our code measured, and Clef's answers. */
const linkedin: LinkedinReport = {
	skipped: null,
	flags: [{ flag: "gap", details: { from: "2021-04", to: "2022-01", months: 9 } }],
	recommendations: [
		{
			writer: "Hesham Adel",
			headline: "Engineering Manager at Paymob",
			text: "I managed Galal for two years; he rebuilt our payouts service.",
			relationship: { "managed-directly": 1 },
			quality: { specific: 0.6, relevant: 0.4 },
		},
	],
	answers: { "timeline-match": { consistent: 0.9, "minor-differences": 0.1 } },
	prompt: "applications/0b6f/analysis/prompts/linkedin/prompt.txt",
};

/** A CV read, with Clef's answers. */
const cv: CvReport = {
	skipped: null,
	answers: { seniority: { senior: 0.8, mid: 0.2 } },
	prompt: "applications/0b6f/analysis/prompts/cv/prompt.txt",
};

/** A GitHub read: weekly activity, one repository read closely, and one merged fix. */
const github: GithubReport = {
	skipped: null,
	activity: {
		year: { level: "weekly", activeDays: 53, contributions: 61 },
		halfYear: { level: "monthly", activeDays: 9, contributions: 12 },
	},
	pick: {
		repositories: ["ledger", "dotfiles"],
		answers: {
			"pick-1": { skip: 0.1, relevant: 0.9 },
			"pick-2": { skip: 0.95, interesting: 0.05 },
		},
		prompt: "applications/0b6f/analysis/prompts/github/pick/prompt.txt",
	},
	repositories: [
		{
			name: "ledger",
			url: "https://github.com/galal/ledger",
			summary: {
				files: 42,
				sourceFiles: 20,
				testFiles: 8,
				docsFiles: 2,
				ci: [".github/workflows/test.yml"],
				secrets: [],
				dependencyUpdates: true,
				securityPolicy: false,
				truncated: false,
			},
			conventional: { level: "most", commits: 30, conventional: 21 },
			commits: 64,
			answers: { complexity: { application: 0.8, library: 0.2 }, security: { basic: 1 } },
			prompt: "applications/0b6f/analysis/prompts/github/repositories/ledger/prompt.txt",
		},
	],
	openSource: {
		level: "occasional",
		pullRequestCount: 3,
		mergedCount: 1,
		issueCount: 2,
		pullRequests: [
			{
				title: "Fix the parser on empty input",
				url: "https://github.com/acme/parser/pull/13",
				repository: "acme/parser",
				stars: 1500,
				state: "merged",
				createdAt: 1,
				additions: 20,
				deletions: 4,
				files: 2,
			},
		],
		issues: [
			{
				title: "Crash on Windows paths",
				url: "https://github.com/acme/parser/issues/12",
				repository: "acme/parser",
				createdAt: 1,
			},
		],
		answers: { "kind-1": { fix: 0.9, feature: 0.1 } },
		prompt: "applications/0b6f/analysis/prompts/github/pull-requests/prompt.txt",
	},
};

/** A fresh application to analyse. */
async function application(): Promise<ApplicationId> {
	const { userId, cv } = await candidate();
	const open = await job(newOrgId());
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	return applied.id;
}

function buildLinkedinAnalysis(applicationId: ApplicationId): Analysis {
	return { applicationId, source: "linkedin", version: 2, report: linkedin, createdAt: 1 };
}

describe("Analyses", () => {
	it("saves what analysing each source found, and reads them back in one go", async () => {
		const applicationId = await application();
		const read: Analysis = { applicationId, source: "cv", version: 1, report: cv, createdAt: 1 };

		await analyses.save(buildLinkedinAnalysis(applicationId));
		await analyses.save(read);

		const found = await analyses.ofApplication(applicationId);
		expect(found).toHaveLength(2);
		expect(found).toEqual(expect.arrayContaining([buildLinkedinAnalysis(applicationId), read]));
	});

	it("saves a GitHub's report, and one with nothing read", async () => {
		const applicationId = await application();
		const read: Analysis = {
			applicationId,
			source: "github",
			version: 1,
			report: github,
			createdAt: 1,
		};

		await analyses.save(read);
		expect(await analyses.ofApplication(applicationId)).toEqual([read]);

		const skipped: Analysis = {
			...read,
			report: {
				skipped: "no-github",
				activity: null,
				pick: null,
				repositories: [],
				openSource: null,
			},
		};
		await analyses.save(skipped);
		expect(await analyses.ofApplication(applicationId)).toEqual([skipped]);
	});

	it("replaces an earlier analysis of the same source", async () => {
		const applicationId = await application();
		await analyses.save(buildLinkedinAnalysis(applicationId));

		const again: Analysis = {
			applicationId,
			source: "linkedin",
			version: 3,
			report: { ...linkedin, skipped: "unreadable", answers: {}, prompt: null },
			createdAt: 2,
		};
		await analyses.save(again);

		expect(await analyses.ofApplication(applicationId)).toEqual([again]);
	});

	it("finds nothing before analysis ran, nor another application's", async () => {
		const applicationId = await application();
		await analyses.save(buildLinkedinAnalysis(await application()));

		expect(await analyses.ofApplication(applicationId)).toEqual([]);
	});

	it("reads the CV's report alone, and nothing before the CV was analysed", async () => {
		const applicationId = await application();
		await analyses.save(buildLinkedinAnalysis(applicationId));

		expect(await analyses.cvReport(applicationId)).toBeNull();

		await analyses.save({ applicationId, source: "cv", version: 1, report: cv, createdAt: 1 });
		expect(await analyses.cvReport(applicationId)).toEqual(cv);
	});

	it("reads the LinkedIn's report alone, and nothing before the LinkedIn was analysed", async () => {
		const applicationId = await application();
		await analyses.save({ applicationId, source: "cv", version: 1, report: cv, createdAt: 1 });

		expect(await analyses.linkedinReport(applicationId)).toBeNull();

		await analyses.save(buildLinkedinAnalysis(applicationId));
		expect(await analyses.linkedinReport(applicationId)).toEqual(linkedin);
	});

	it("reads the GitHub's report alone, and nothing before the GitHub was analysed", async () => {
		const applicationId = await application();
		await analyses.save({ applicationId, source: "cv", version: 1, report: cv, createdAt: 1 });

		expect(await analyses.githubReport(applicationId)).toBeNull();

		await analyses.save({
			applicationId,
			source: "github",
			version: 1,
			report: github,
			createdAt: 1,
		});
		expect(await analyses.githubReport(applicationId)).toEqual(github);
	});

	it("reads every source's report under its source, null for one not analysed", async () => {
		const applicationId = await application();
		await analyses.save(buildLinkedinAnalysis(applicationId));
		await analyses.save({ applicationId, source: "cv", version: 1, report: cv, createdAt: 1 });
		await analyses.save({
			applicationId,
			source: "github",
			version: 1,
			report: github,
			createdAt: 1,
		});

		expect(await analyses.reportBySource(applicationId)).toEqual({ cv, linkedin, github });
		expect(await analyses.reportBySource(await application())).toEqual({
			cv: null,
			linkedin: null,
			github: null,
		});
	});

	it("refuses a report in another source's shape", async () => {
		const applicationId = await application();
		const crossed = { ...buildLinkedinAnalysis(applicationId), source: "cv" };

		expect(AnalysisSchema.safeParse(crossed).success).toBe(false);
	});

	it("refuses a prompt that is not a key under prompts/: the text itself, say", async () => {
		const applicationId = await application();
		const text = {
			...buildLinkedinAnalysis(applicationId),
			report: { ...linkedin, prompt: "# Job" },
		};

		expect(AnalysisSchema.safeParse(text).success).toBe(false);
	});
});

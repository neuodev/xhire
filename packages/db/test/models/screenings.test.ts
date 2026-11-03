import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Applications } from "@/models/applications";
import { Screenings } from "@/models/screenings";
import {
	type CvReport,
	type GithubReport,
	type LinkedinReport,
	type Screening,
	ScreeningSchema,
} from "@/schemas/screenings";

const applications = new Applications();
const screenings = new Screenings();

/** A LinkedIn read, with one recommendation, a gap our code measured, and Clef's answers. */
const linkedin: LinkedinReport = {
	silence: null,
	flags: [{ flag: "gap", facts: { from: "2021-04", to: "2022-01", months: 9 } }],
	recommendations: [
		{
			writer: "Mona Adel",
			headline: "Engineering Manager at Paymob",
			text: "I managed Sara for two years; she rebuilt our payouts service.",
			relationship: { "managed-directly": 1 },
			quality: { specific: 0.6, relevant: 0.4 },
		},
	],
	answers: { "timeline-match": { consistent: 0.9, "minor-differences": 0.1 } },
	prompt: "prompts/0b6f/linkedin.txt",
};

/** A CV read, with Clef's answers. */
const cv: CvReport = {
	silence: null,
	answers: { seniority: { senior: 0.8, mid: 0.2 } },
	prompt: "prompts/0b6f/cv.txt",
};

/** A GitHub read: weekly activity, one repository read closely, and one merged fix. */
const github: GithubReport = {
	silence: null,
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
		prompt: "prompts/0b6f/github/pick.txt",
	},
	repositories: [
		{
			name: "ledger",
			url: "https://github.com/sara/ledger",
			facts: {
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
			prompt: "prompts/0b6f/github/repositories/ledger.txt",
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
		prompt: "prompts/0b6f/github/pull-requests.txt",
	},
};

/** A fresh application to screen. */
async function application(): Promise<ApplicationId> {
	const { userId, cv } = await candidate();
	const open = await job(newOrgId());
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	if (applied === null) throw new Error("the candidate should have applied");
	return applied.id;
}

function linkedinScreening(applicationId: ApplicationId): Screening {
	return { applicationId, source: "linkedin", version: 2, report: linkedin, createdAt: 1 };
}

describe("Screenings", () => {
	it("saves what screening each source found, and reads it back", async () => {
		const applicationId = await application();
		const read: Screening = { applicationId, source: "cv", version: 1, report: cv, createdAt: 1 };

		await screenings.save(linkedinScreening(applicationId));
		await screenings.save(read);

		expect(await screenings.get(applicationId, "linkedin")).toEqual(
			linkedinScreening(applicationId),
		);
		expect(await screenings.get(applicationId, "cv")).toEqual(read);
	});

	it("saves a GitHub's report, and one with nothing read", async () => {
		const applicationId = await application();
		const read: Screening = {
			applicationId,
			source: "github",
			version: 1,
			report: github,
			createdAt: 1,
		};

		await screenings.save(read);
		expect(await screenings.get(applicationId, "github")).toEqual(read);

		const silent: Screening = {
			...read,
			report: {
				silence: "no-github",
				activity: null,
				pick: null,
				repositories: [],
				openSource: null,
			},
		};
		await screenings.save(silent);
		expect(await screenings.get(applicationId, "github")).toEqual(silent);
	});

	it("replaces an earlier screening of the same source", async () => {
		const applicationId = await application();
		await screenings.save(linkedinScreening(applicationId));

		const again: Screening = {
			applicationId,
			source: "linkedin",
			version: 3,
			report: { ...linkedin, silence: "unreadable", answers: {}, prompt: null },
			createdAt: 2,
		};
		await screenings.save(again);

		expect(await screenings.get(applicationId, "linkedin")).toEqual(again);
	});

	it("returns null for a source not screened yet", async () => {
		const applicationId = await application();

		expect(await screenings.get(applicationId, "cv")).toBeNull();
	});

	it("refuses a report in another source's shape", async () => {
		const applicationId = await application();
		const crossed = { ...linkedinScreening(applicationId), source: "cv" };

		expect(ScreeningSchema.safeParse(crossed).success).toBe(false);
	});

	it("refuses a prompt that is not a key under prompts/: the text itself, say", async () => {
		const applicationId = await application();
		const text = { ...linkedinScreening(applicationId), report: { ...linkedin, prompt: "# Job" } };

		expect(ScreeningSchema.safeParse(text).success).toBe(false);
	});
});

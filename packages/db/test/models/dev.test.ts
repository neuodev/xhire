import { newUserId } from "@test/fixtures";
import { type Applied, application } from "@test/seed";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Applications } from "@/models/applications";
import { Dev } from "@/models/dev";
import { Interviews } from "@/models/interviews";
import { Linkedin } from "@/models/linkedin";
import { Screenings } from "@/models/screenings";
import { Transactions } from "@/models/transactions";
import { Usage } from "@/models/usage";

const dev = new Dev();
const applications = new Applications();
const interviews = new Interviews();
const linkedin = new Linkedin();
const screenings = new Screenings();
const transactions = new Transactions();
const usage = new Usage();

/** A week, in ms. */
const WEEK_MS = 7 * 24 * 3_600_000;

/**
 * Everything the application workflow writes for an application, as a full run leaves it:
 * what screening scraped and found, its charges (analysis settled, the interview's pending),
 * what its requests cost, and the interview it invited the candidate to, with one question.
 */
async function worked({ orgId, jobId, applicationId }: Applied): Promise<void> {
	await linkedin.keep({
		applicationId,
		fetchedAt: 1,
		profile: {
			username: "sara-ahmed",
			headline: null,
			about: null,
			photo: null,
			registeredAt: null,
			raw: { publicIdentifier: "sara-ahmed" },
		},
		positions: [],
		schools: [],
		skills: [{ name: "Go", raw: { name: "Go" } }],
		recommendations: [],
		posts: [],
		comments: [],
	});
	await screenings.save({
		applicationId,
		source: "cv",
		version: 1,
		createdAt: 1,
		report: { silence: null, answers: {}, prompt: null },
	});
	const analysis = await transactions.hold({
		id: crypto.randomUUID(),
		applicationId,
		stage: "candidate-analysis",
	});
	if (analysis === null) throw new Error("the analysis should be held");
	await transactions.settle(analysis.id);
	await transactions.hold({ id: crypto.randomUUID(), applicationId, stage: "screening-interview" });
	await usage.record([
		{
			id: crypto.randomUUID(),
			orgId,
			jobId,
			applicationId,
			sessionId: null,
			phase: "screening",
			task: "cv",
			provider: "cloudflare",
			model: "clef",
			mode: "direct",
			inputTokens: 1_000,
			outputTokens: 0,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			inputPrice: 0.24,
			outputPrice: 0,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			costUsd: 0.00024,
			prompt: `prompts/${applicationId}/cv.txt`,
			createdAt: 1,
		},
	]);
	await interviews.invite({
		id: crypto.randomUUID(),
		applicationId,
		kind: "screening",
		plan: `interviews/${applicationId}/plan.json`,
		invitedAt: 1,
		expiresAt: 1 + WEEK_MS,
		sections: [
			{
				id: crypto.randomUUID(),
				name: "resume-walkthrough",
				position: 0,
				questions: [
					{
						id: crypto.randomUUID(),
						position: 0,
						question: "Walk me through your work on refunds at Paymob.",
						priority: "must",
						minutes: 3,
						followUps: [],
						listenFor: [],
					},
				],
			},
		],
	});
}

/** How many rows of each table the workflow writes to hold the application. */
async function rowsOf(applicationId: string) {
	const count = async (
		table: "linkedinProfiles" | "screenings" | "interviews" | "modelUsage" | "transactions",
	) => {
		const rows = await db
			.selectFrom(table)
			.select("applicationId")
			.where("applicationId", "=", applicationId)
			.execute();
		return rows.length;
	};
	const questions = await db
		.selectFrom("interviewQuestions")
		.innerJoin("interviewSections", "interviewSections.id", "interviewQuestions.sectionId")
		.innerJoin("interviews", "interviews.id", "interviewSections.interviewId")
		.select("interviewQuestions.id")
		.where("interviews.applicationId", "=", applicationId)
		.execute();
	return {
		linkedin: await count("linkedinProfiles"),
		screenings: await count("screenings"),
		interviews: await count("interviews"),
		questions: questions.length,
		usage: await count("modelUsage"),
		transactions: await count("transactions"),
	};
}

describe("Dev.rewindApplication", () => {
	it("deletes everything the workflow wrote for the application, keeping the application", async () => {
		const applied = await application();
		await transactions.grant({
			orgId: applied.orgId,
			actorId: newUserId(),
			amount: 50_000,
			note: "Test",
		});
		await worked(applied);

		await dev.rewindApplication(applied.applicationId);

		expect(await rowsOf(applied.applicationId)).toEqual({
			linkedin: 0,
			screenings: 0,
			interviews: 0,
			questions: 0,
			usage: 0,
			transactions: 0,
		});
		expect(await applications.byId(applied.applicationId)).not.toBeNull();
		// The charges are gone, so the credit they took is free again; the grant stays.
		expect(await transactions.balance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: 50_000,
			held: 0,
			available: 50_000,
		});
	});

	it("leaves another application of the same job as it was", async () => {
		const applied = await application();
		await transactions.grant({
			orgId: applied.orgId,
			actorId: newUserId(),
			amount: 50_000,
			note: "Test",
		});
		const other = await application(applied.orgId);
		await worked(applied);
		await worked(other);
		const before = await rowsOf(other.applicationId);

		await dev.rewindApplication(applied.applicationId);

		expect(await rowsOf(other.applicationId)).toEqual(before);
		expect(before).toEqual({
			linkedin: 1,
			screenings: 1,
			interviews: 1,
			questions: 1,
			usage: 1,
			transactions: 2,
		});
	});

	it("does nothing for an application the workflow wrote nothing for, and refuses an id no uuid", async () => {
		const { applicationId } = await application();

		await dev.rewindApplication(applicationId);

		expect(await applications.byId(applicationId)).not.toBeNull();
		await expect(dev.rewindApplication("nope")).rejects.toThrow();
	});
});

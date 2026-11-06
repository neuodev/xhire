import { localBucket } from "@test/bucket";
import { mockClef } from "@test/clef";
import { application, memoryDb } from "@test/db";
import { cvReport } from "@test/interview/fixtures";
import { pdf } from "@test/pdf";
import {
	type ApplicationId,
	type InterviewId,
	newApplicationId,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadApplication } from "@/activities/application";
import {
	judgeScreening,
	readScreeningEvidence,
	saveInterviewEvaluation,
} from "@/activities/interview/screening";

/**
 * Reading what a screening interview left, and asking Clef about it: a real database and bucket and our own
 * code, with only Clef stood in for at `fetch`.
 */

const bucket = await localBucket("xhire");

/** When the candidate was invited, and when it runs out, in ms since the epoch. */
const INVITED_AT = 1_000;
const EXPIRES_AT = 900_000;

/** An interview of a new application, its plan in D1, with no file of it in the bucket. */
async function invite() {
	const applicationId = await application({ linkedin: null });
	const interviewId = newInterviewId();
	const questionId = newInterviewQuestionId();
	await models.interviews.invite({
		id: interviewId,
		applicationId,
		kind: "screening",
		plan: storage.plans.plan(applicationId, interviewId),
		invitedAt: INVITED_AT,
		expiresAt: EXPIRES_AT,
		sections: [
			{
				id: newSectionId(),
				name: "technical-skills",
				position: 0,
				questions: [
					{
						id: questionId,
						position: 0,
						question: "Why Kafka?",
						priority: "must",
						minutes: 3,
						followUps: [],
						listenFor: ["Names what it traded off."],
						code: null,
						truth: null,
					},
				],
			},
		],
	});
	return { applicationId, interviewId, questionId };
}

/** Keeps a session of the interview, opened at `openedAt`, and its transcript when it has lines. */
async function holdCall({
	applicationId,
	interviewId,
	room,
	openedAt,
	lines,
}: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
	room: string;
	openedAt: number;
	lines: { role: string; text: string }[] | null;
}) {
	await models.interviews.saveSession({
		roomSid: room,
		interviewId,
		openedAt,
		seenAt: openedAt + 1,
		closeReason: null,
	});
	if (lines === null) return;
	const folder = storage.calls.folder(applicationId, "screening");
	const items = lines.map((line) => ({ type: "message", role: line.role, content: [line.text] }));
	bucket.put(
		storage.calls.record({ folder, record: "transcript", room }),
		new TextEncoder().encode(JSON.stringify({ items })),
	);
}

beforeAll(() => {
	bucket.stubEnv();
});

beforeEach(() => {
	memoryDb();
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "abc123");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("readScreeningEvidence", () => {
	it("reads each call in order, as it was said", async () => {
		const seeded = await invite();
		await holdCall({
			...seeded,
			room: "RM_second",
			openedAt: 200,
			lines: [{ role: "user", text: "Back again." }],
		});
		await holdCall({
			...seeded,
			room: "RM_first",
			openedAt: 100,
			lines: [{ role: "assistant", text: "Hello, Galal." }],
		});

		const read = await readScreeningEvidence(seeded.applicationId);

		expect(read.interviewId).toBe(seeded.interviewId);
		expect(read.evidence.calls).toEqual([
			["Interviewer: Hello, Galal."],
			["Candidate: Back again."],
		]);
		expect(read.evidence.lost).toBe(0);
	});

	it("counts a call that left no transcript, and goes on with the rest", async () => {
		const seeded = await invite();
		await holdCall({ ...seeded, room: "RM_gone", openedAt: 100, lines: null });
		await holdCall({
			...seeded,
			room: "RM_kept",
			openedAt: 200,
			lines: [{ role: "user", text: "Kept." }],
		});

		const read = await readScreeningEvidence(seeded.applicationId);

		expect(read.evidence.calls).toEqual([["Candidate: Kept."]]);
		expect(read.evidence.lost).toBe(1);
	});

	it("adds up the time talked across its sessions from the first question, and none before", async () => {
		const seeded = await invite();
		const before = await readScreeningEvidence(seeded.applicationId);
		expect(before.evidence.talkedMs).toBe(0);

		await holdCall({ ...seeded, room: "RM_first", openedAt: 100, lines: null });
		await holdCall({ ...seeded, room: "RM_second", openedAt: 200, lines: null });
		const unstarted = await readScreeningEvidence(seeded.applicationId);
		expect(unstarted.evidence.talkedMs).toBe(0);

		/**
		 * Started at 100, as the first call opened: each session is seen a millisecond after it opens,
		 * (101 − 100) + (201 − 200) = 2 ms.
		 */
		const asked = { interviewId: seeded.interviewId, questionId: seeded.questionId };
		await models.interviews.startQuestion({ ...asked, startedAt: 100 });
		const read = await readScreeningEvidence(seeded.applicationId);
		expect(read.evidence.talkedMs).toBe(2);
	});

	it("reads the plan and the notes from D1", async () => {
		const seeded = await invite();
		await models.interviews.addNote({
			id: newNoteId(),
			interviewId: seeded.interviewId,
			questionId: null,
			text: "Went quiet on the outage.",
			createdAt: 1,
		});

		const read = await readScreeningEvidence(seeded.applicationId);

		expect(read.evidence.sections.at(0)?.questions.at(0)?.question).toBe("Why Kafka?");
		expect(read.evidence.notes).toEqual(["Went quiet on the outage."]);
	});

	it("reads the CV they applied with, and what the analysis found", async () => {
		const seeded = await invite();
		const applicant = await loadApplication(seeded.applicationId);
		bucket.put(applicant.cv, pdf({ pages: [["Led the payments team."]] }));
		await models.analyses.save({
			applicationId: seeded.applicationId,
			source: "cv",
			version: 1,
			createdAt: 1,
			report: cvReport,
		});

		const read = await readScreeningEvidence(seeded.applicationId);

		expect(read.evidence.cv).toContain("Led the payments team.");
		expect(read.evidence.analyzed).toEqual({ cv: cvReport, linkedin: null, github: null });
	});

	it("has no CV when the bucket has none, and nothing analysed", async () => {
		const seeded = await invite();

		const read = await readScreeningEvidence(seeded.applicationId);

		expect(read.evidence.cv).toBeNull();
		expect(read.evidence.analyzed).toEqual({ cv: null, linkedin: null, github: null });
	});

	it("fails without retry for an application with no screening interview", async () => {
		const applicationId = await application({ linkedin: null });

		await expect(readScreeningEvidence(applicationId)).rejects.toMatchObject({
			type: "InterviewNotFound",
			nonRetryable: true,
		});
	});

	it("fails without retry for an application that does not exist", async () => {
		await expect(readScreeningEvidence(newApplicationId())).rejects.toMatchObject({
			type: "ApplicationNotFound",
			nonRetryable: true,
		});
	});
});

/** How a call went, for an evaluation to keep. */
const SUMMARY = {
	reason: "covered",
	must: { done: 1, total: 1 },
	talkedMs: 2,
	transcripts: { read: 1, lost: 0 },
} as const;

describe("saveInterviewEvaluation", () => {
	it("keeps what the evaluation found, and replaces it when saved again", async () => {
		const seeded = await invite();
		const answered = {
			interviewId: seeded.interviewId,
			version: 1,
			report: {
				skipped: null,
				summary: SUMMARY,
				answers: { "technical-depth": { deep: 1 } },
				prompt: "prompts/evaluation.txt",
			},
			createdAt: 1,
		};
		const skipped = {
			...answered,
			report: { skipped: "no-transcript", summary: SUMMARY, answers: {}, prompt: null },
			createdAt: 2,
		} as const;

		await saveInterviewEvaluation(answered);
		expect(await models.interviews.readEvaluation(seeded.interviewId)).toEqual(answered);

		await saveInterviewEvaluation(skipped);
		expect(await models.interviews.readEvaluation(seeded.interviewId)).toEqual(skipped);
	});
});

describe("judgeScreening", () => {
	it("keeps what it sends in the bucket first, and asks Clef about what was left", async () => {
		const seeded = await invite();
		const requests = mockClef();
		const asked = { interviewId: seeded.interviewId, questionId: seeded.questionId };
		await models.interviews.startQuestion({ ...asked, startedAt: INVITED_AT });
		await models.interviews.finishQuestion({
			...asked,
			status: "done",
			endedAt: INVITED_AT,
			recap: "It kept up.",
			heard: [],
		});
		await holdCall({
			...seeded,
			room: "RM_call",
			openedAt: 100,
			lines: [{ role: "user", text: "It kept up." }],
		});
		const read = await readScreeningEvidence(seeded.applicationId);

		const judgement = await judgeScreening({
			applicationId: seeded.applicationId,
			interviewId: seeded.interviewId,
			evidence: read.evidence,
		});

		const key = `prompts/${seeded.applicationId}/interviews/${seeded.interviewId}/evaluation.txt`;
		expect(judgement.prompt).toBe(key);
		expect(bucket.text(key)).toContain("Candidate: It kept up.");
		expect(requests.at(0)?.state).toContain("Candidate: It kept up.");
		expect(Object.keys(requests.at(0)?.questions ?? {})).toEqual([
			"technical-depth",
			"stands-behind-cv",
			"question-1",
		]);
		expect(judgement.answers).toHaveProperty("technical-depth");
		expect(judgement.request?.model).toBe("clef");
	});
});

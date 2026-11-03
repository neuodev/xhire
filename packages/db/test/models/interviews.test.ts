import { application, technical } from "@test/seed";
import {
	type ApplicationId,
	type InterviewId,
	type InterviewQuestionId,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Interviews } from "@/models/interviews";
import { MAX_CODE_LENGTH, type NewInterview } from "@/schemas/interviews";

/** The model under test. */
const interviews = new Interviews();

/** An hour, in ms. */
const HOUR_MS = 3_600_000;
/** A week, in ms: 7 × 24 × 3,600,000 = 604,800,000. */
const WEEK_MS = 7 * 24 * HOUR_MS;

/** A question the plan asks, pending, with how to dig in and what to listen for. */
function question(position: number, text: string, priority: "must" | "if-time" = "must") {
	return {
		id: newInterviewQuestionId(),
		position,
		question: text,
		priority,
		minutes: 3,
		followUps: ["Why that way?", "What would you change?"],
		listenFor: ["Their own part in it."],
		code: null,
		truth: null,
	};
}

/**
 * The screening interview the engine invites the candidate of `applicationId` to: two
 * sections, the walkthrough with one question, culture fit with two.
 */
function invitation(applicationId: ApplicationId): NewInterview {
	return {
		id: newInterviewId(),
		applicationId,
		kind: "screening",
		plan: `interviews/${applicationId}/plan.json`,
		invitedAt: 1,
		expiresAt: 1 + WEEK_MS,
		sections: [
			{
				id: newSectionId(),
				name: "resume-walkthrough",
				position: 0,
				questions: [question(0, "Walk me through your work on refunds at Paymob.")],
			},
			{
				id: newSectionId(),
				name: "culture-fit",
				position: 1,
				questions: [
					question(0, "How do you handle feedback on your code?"),
					question(1, "Which working environment do you do your best work in?", "if-time"),
				],
			},
		],
	};
}

/** The id of the invitation's question at this position of the section at this position. */
function questionAt(
	interview: NewInterview,
	section: number,
	position: number,
): InterviewQuestionId {
	const question = interview.sections.at(section)?.questions.at(position);
	if (question === undefined) throw new Error(`No question ${section}.${position}`);
	return question.id;
}

/** Where the call stands with the interview's question: its status, moments and what was heard. */
async function statusOf(interviewId: InterviewId, questionId: InterviewQuestionId) {
	const sections = await interviews.sections(interviewId);
	const question = sections
		.flatMap(({ questions }) => questions)
		.find(({ id }) => id === questionId);
	if (question === undefined) throw new Error(`No question ${questionId}`);
	const { status, startedAt, endedAt, recap, heard } = question;
	return { status, startedAt, endedAt, recap, heard };
}

/** What the agent heard of an answered question. */
const ANSWERED = {
	recap: "Led the refunds rewrite herself, with one other engineer.",
	heard: [{ point: "Their own part in it.", shown: true }],
};

/** Why the agent skipped a question it never asked. */
const UNASKED = { recap: "Skipped: time was short for an if-time question.", heard: [] };

/** Code a candidate writes. */
const TWO_SUM = { language: "python", code: "def two_sum(nums):" } as const;
/** TWO_SUM with its target added. */
const TARGET = { language: "python", code: "def two_sum(nums, target):" } as const;

/** The interview's snapshots as code and time. */
async function snapshotsOf(interviewId: InterviewId) {
	const snapshots = await interviews.snapshots(interviewId);
	return snapshots.map(({ code, takenAt }) => ({ code, takenAt }));
}

describe("Interviews' code", () => {
	it("saves the code, keeping the newest save, and has none before", async () => {
		const interviewId = await technical();
		expect(await interviews.code(interviewId)).toBeNull();

		await interviews.saveCode({ interviewId, ...TARGET, savedAt: 2 });
		await interviews.saveCode({ interviewId, ...TWO_SUM, savedAt: 1 });

		expect(await interviews.code(interviewId)).toEqual({ interviewId, ...TARGET, savedAt: 2 });
	});

	it("keeps each language's code, the one saved last open", async () => {
		const interviewId = await technical();
		const go = { language: "go", code: "func twoSum() {}" } as const;

		await interviews.saveCode({ interviewId, ...TWO_SUM, savedAt: 1 });
		await interviews.saveCode({ interviewId, ...go, savedAt: 2 });

		expect(await interviews.codes(interviewId)).toEqual([
			{ interviewId, ...go, savedAt: 2 },
			{ interviewId, ...TWO_SUM, savedAt: 1 },
		]);
		expect(await interviews.code(interviewId)).toEqual({ interviewId, ...go, savedAt: 2 });

		await interviews.saveCode({ interviewId, ...TARGET, savedAt: 3 });

		expect(await interviews.code(interviewId)).toEqual({ interviewId, ...TARGET, savedAt: 3 });
	});

	it("takes code in SQL, which the tables leave to CodeSchema", async () => {
		const interviewId = await technical();
		const sql = { language: "sql", code: "SELECT name FROM employees;" } as const;

		await interviews.addSnapshot({ interviewId, ...sql, takenAt: 40 });

		expect(await interviews.snapshots(interviewId)).toMatchObject([{ ...sql, takenAt: 40 }]);
		expect(await interviews.code(interviewId)).toEqual({ interviewId, ...sql, savedAt: 40 });
	});

	it("keeps a snapshot each time, and the latest as the saved code", async () => {
		const interviewId = await technical();

		await interviews.addSnapshot({ interviewId, ...TWO_SUM, takenAt: 5 });
		await interviews.addSnapshot({ interviewId, ...TWO_SUM, takenAt: 40 });
		await interviews.addSnapshot({ interviewId, ...TARGET, takenAt: 50 });
		await interviews.addSnapshot({ interviewId, ...TARGET, language: "ruby", takenAt: 60 });

		expect(await snapshotsOf(interviewId)).toEqual([
			{ code: TWO_SUM.code, takenAt: 5 },
			{ code: TWO_SUM.code, takenAt: 40 },
			{ code: TARGET.code, takenAt: 50 },
			{ code: TARGET.code, takenAt: 60 },
		]);
		expect(await interviews.code(interviewId)).toEqual({
			interviewId,
			...TARGET,
			language: "ruby",
			savedAt: 60,
		});
	});

	it("orders snapshots by time, and never moves the saved code back", async () => {
		const interviewId = await technical();

		await interviews.addSnapshot({ interviewId, ...TWO_SUM, takenAt: 40 });
		await interviews.saveCode({ interviewId, ...TARGET, savedAt: 50 });
		await interviews.addSnapshot({ interviewId, ...TWO_SUM, takenAt: 10 });

		expect(await snapshotsOf(interviewId)).toEqual([
			{ code: TWO_SUM.code, takenAt: 10 },
			{ code: TWO_SUM.code, takenAt: 40 },
		]);
		expect(await interviews.code(interviewId)).toMatchObject({ ...TARGET, savedAt: 50 });
	});

	it("keeps each interview's snapshots apart", async () => {
		const [mine, theirs] = await Promise.all([technical(), technical()]);

		await interviews.addSnapshot({ interviewId: mine, ...TWO_SUM, takenAt: 5 });
		await interviews.addSnapshot({ interviewId: theirs, ...TWO_SUM, takenAt: 6 });

		expect(await snapshotsOf(mine)).toEqual([{ code: TWO_SUM.code, takenAt: 5 }]);
		expect(await snapshotsOf(theirs)).toEqual([{ code: TWO_SUM.code, takenAt: 6 }]);
	});

	it("keeps no code past MAX_CODE_LENGTH", async () => {
		const interviewId = await technical();
		const long = { language: "python", code: "x".repeat(MAX_CODE_LENGTH + 1) } as const;

		await expect(interviews.saveCode({ interviewId, ...long, savedAt: 1 })).rejects.toThrow();
		expect(await interviews.code(interviewId)).toBeNull();
	});

	it("keeps no snapshot, nor code, for an interview it does not hold", async () => {
		const interviewId = newInterviewId();

		await expect(interviews.addSnapshot({ interviewId, ...TWO_SUM, takenAt: 1 })).rejects.toThrow();
		expect(await interviews.snapshots(interviewId)).toEqual([]);
		expect(await interviews.code(interviewId)).toBeNull();
	});
});

describe("Interviews", () => {
	it("invites the candidate, once however many times it is asked", async () => {
		const { applicationId } = await application();
		const { sections, ...interview } = invitation(applicationId);

		await interviews.invite({ ...interview, sections });
		await interviews.invite({ ...interview, sections, plan: "interviews/other.json" });

		expect(await interviews.get(interview.id)).toEqual({
			...interview,
			status: "invited",
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
		expect(await interviews.sections(interview.id)).toHaveLength(2);
	});

	it("writes the plan's sections and their questions, in order, every question pending", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);

		await interviews.invite(interview);

		const pending = { status: "pending", startedAt: null, endedAt: null, recap: null, heard: null };
		expect(await interviews.sections(interview.id)).toEqual(
			interview.sections.map(({ questions, ...section }) => ({
				...section,
				interviewId: interview.id,
				questions: questions.map((asked) => ({ ...asked, sectionId: section.id, ...pending })),
			})),
		);
	});

	it("keeps the lines a question shows and what they really do, for the technical interview", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		const shown = {
			...question(0, "What happens to the tokens after an hour?"),
			code: { path: "src/limiter.ts", from: 1, to: 3 },
			truth: "Tokens grow by the gap times the rate, with no cap.",
		};
		const [first] = interview.sections;
		if (first === undefined) throw new Error("the invitation has a section");

		await interviews.invite({ ...interview, sections: [{ ...first, questions: [shown] }] });

		const [read] = await interviews.sections(interview.id);
		expect(read?.questions.at(0)).toMatchObject({ code: shown.code, truth: shown.truth });
	});

	it("fails to read a question whose lines are not the shape a question shows", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);

		await db
			.updateTable("interviewQuestions")
			.set({ code: JSON.stringify({ path: "src/limiter.ts" }) })
			.where("id", "=", questionAt(interview, 0, 0))
			.execute();

		await expect(interviews.sections(interview.id)).rejects.toThrow();
	});

	it("fails to read a question whose follow-ups are not JSON", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);

		await db
			.updateTable("interviewQuestions")
			.set({ followUps: "Why that way?" })
			.where("id", "=", questionAt(interview, 0, 0))
			.execute();

		await expect(interviews.sections(interview.id)).rejects.toThrow("json");
	});

	it("invites to one interview of each kind per application, writing nothing of a second", async () => {
		const { applicationId } = await application();
		await interviews.invite(invitation(applicationId));
		const second = invitation(applicationId);

		await expect(interviews.invite(second)).rejects.toThrow();

		expect(await interviews.sections(second.id)).toEqual([]);
		await interviews.invite({ ...invitation(applicationId), kind: "technical" });
	});

	it("invites to an interview with no sections yet", async () => {
		const { applicationId } = await application();
		const interview = { ...invitation(applicationId), sections: [] };

		await interviews.invite(interview);

		expect(await interviews.get(interview.id)).toMatchObject({ status: "invited" });
		expect(await interviews.sections(interview.id)).toEqual([]);
	});

	it("ends an invited interview with the agent's reason, once", async () => {
		const { applicationId } = await application();
		const { id } = invitation(applicationId);
		await interviews.invite({ ...invitation(applicationId), id });

		await interviews.end({ id, reason: "covered", endedAt: HOUR_MS });
		await interviews.end({ id, reason: "candidate-left", endedAt: 2 * HOUR_MS });

		expect(await interviews.get(id)).toMatchObject({
			status: "completed",
			endReason: "covered",
			endedAt: HOUR_MS,
		});
	});

	it("expires an invited interview, but never one already completed", async () => {
		const { applicationId } = await application();
		const expiring = invitation(applicationId);
		await interviews.invite(expiring);

		await interviews.expire({ id: expiring.id, endedAt: WEEK_MS });

		expect(await interviews.get(expiring.id)).toMatchObject({
			status: "expired",
			endedAt: WEEK_MS,
			endReason: null,
		});

		const other = await application();
		const completed = invitation(other.applicationId);
		await interviews.invite(completed);
		await interviews.end({ id: completed.id, reason: "covered", endedAt: HOUR_MS });
		await interviews.expire({ id: completed.id, endedAt: WEEK_MS });
		await interviews.end({ id: expiring.id, reason: "covered", endedAt: WEEK_MS });

		expect(await interviews.get(completed.id)).toMatchObject({ status: "completed" });
		expect(await interviews.get(expiring.id)).toMatchObject({ status: "expired" });
	});

	it("starts an invited interview at the candidate's first join, and keeps that moment", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);

		await interviews.start({ id: interview.id, startedAt: HOUR_MS });
		await interviews.start({ id: interview.id, startedAt: 2 * HOUR_MS });

		expect(await interviews.get(interview.id)).toMatchObject({ startedAt: HOUR_MS });

		const other = await application();
		const expired = invitation(other.applicationId);
		await interviews.invite(expired);
		await interviews.expire({ id: expired.id, endedAt: WEEK_MS });
		await interviews.start({ id: expired.id, startedAt: WEEK_MS });
		expect(await interviews.get(expired.id)).toMatchObject({ startedAt: null });
	});

	it("finds the application's interview of a kind, or none before the invitation", async () => {
		const { applicationId } = await application();

		expect(await interviews.ofApplication({ applicationId, kind: "screening" })).toBeNull();

		const interview = invitation(applicationId);
		await interviews.invite(interview);
		expect(await interviews.ofApplication({ applicationId, kind: "screening" })).toMatchObject({
			id: interview.id,
			status: "invited",
		});
		expect(await interviews.ofApplication({ applicationId, kind: "technical" })).toBeNull();
	});

	it("starts a pending question of the interview, keeping the first moment it was asked", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		const scope = { interviewId: interview.id, questionId: questionAt(interview, 0, 0) };

		await interviews.startQuestion({ ...scope, startedAt: HOUR_MS });
		await interviews.startQuestion({ ...scope, startedAt: 2 * HOUR_MS });

		expect(await statusOf(interview.id, scope.questionId)).toEqual({
			status: "in-progress",
			startedAt: HOUR_MS,
			endedAt: null,
			recap: null,
			heard: null,
		});
	});

	it("finishes a question asked as done, and any unfinished one as skipped, with what was heard", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		const asked = questionAt(interview, 1, 0);
		const unasked = questionAt(interview, 1, 1);
		const scope = { interviewId: interview.id, endedAt: 2 * HOUR_MS };

		await interviews.startQuestion({ ...scope, questionId: asked, startedAt: HOUR_MS });
		await interviews.finishQuestion({ ...scope, ...ANSWERED, questionId: asked, status: "done" });
		await interviews.finishQuestion({
			...scope,
			...UNASKED,
			questionId: unasked,
			status: "skipped",
		});

		expect(await statusOf(interview.id, asked)).toEqual({
			status: "done",
			startedAt: HOUR_MS,
			endedAt: 2 * HOUR_MS,
			...ANSWERED,
		});
		expect(await statusOf(interview.id, unasked)).toEqual({
			status: "skipped",
			startedAt: null,
			endedAt: 2 * HOUR_MS,
			...UNASKED,
		});
	});

	it("never finishes an unasked question as done, nor changes a finished one", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		const questionId = questionAt(interview, 0, 0);
		const scope = { interviewId: interview.id, questionId };

		await interviews.finishQuestion({ ...scope, ...ANSWERED, status: "done", endedAt: HOUR_MS });
		expect(await statusOf(interview.id, questionId)).toMatchObject({ status: "pending" });

		await interviews.finishQuestion({ ...scope, ...UNASKED, status: "skipped", endedAt: HOUR_MS });
		await interviews.startQuestion({ ...scope, startedAt: 2 * HOUR_MS });
		await interviews.finishQuestion({
			...scope,
			...ANSWERED,
			status: "done",
			endedAt: 2 * HOUR_MS,
		});
		expect(await statusOf(interview.id, questionId)).toEqual({
			status: "skipped",
			startedAt: null,
			endedAt: HOUR_MS,
			...UNASKED,
		});
	});

	it("marks no question of another interview", async () => {
		const { applicationId } = await application();
		const mine = invitation(applicationId);
		await interviews.invite(mine);
		const other = await application();
		const theirs = invitation(other.applicationId);
		await interviews.invite(theirs);
		const questionId = questionAt(theirs, 0, 0);

		await interviews.startQuestion({ interviewId: mine.id, questionId, startedAt: HOUR_MS });
		await interviews.finishQuestion({
			...UNASKED,
			interviewId: mine.id,
			questionId,
			status: "skipped",
			endedAt: HOUR_MS,
		});

		expect(await statusOf(theirs.id, questionId)).toMatchObject({ status: "pending" });
	});

	it("keeps the agent's notes, about a question or the whole interview, the first first", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		const about = {
			id: newNoteId(),
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			text: "Led the refunds rewrite herself; the team was two people.",
			createdAt: 2 * HOUR_MS,
		};
		const whole = {
			id: newNoteId(),
			interviewId: interview.id,
			questionId: null,
			text: "Asked to switch to English halfway.",
			createdAt: HOUR_MS,
		};

		await interviews.addNote(about);
		await interviews.addNote(whole);

		expect(await interviews.notes(interview.id)).toEqual([whole, about]);
	});

	it("keeps no note about a question of another interview", async () => {
		const { applicationId } = await application();
		const mine = invitation(applicationId);
		await interviews.invite(mine);
		const other = await application();
		const theirs = invitation(other.applicationId);
		await interviews.invite(theirs);

		await expect(
			interviews.addNote({
				id: newNoteId(),
				interviewId: mine.id,
				questionId: questionAt(theirs, 0, 0),
				text: "Not mine.",
				createdAt: HOUR_MS,
			}),
		).rejects.toThrow("not one of the interview's");
		expect(await interviews.notes(mine.id)).toEqual([]);
	});

	it("finds no interview by an id it does not hold", async () => {
		expect(await interviews.get(newInterviewId())).toBeNull();
	});

	it("goes with its application, its sections, questions, notes and code with it", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		await interviews.addNote({
			id: newNoteId(),
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			text: "Led the refunds rewrite.",
			createdAt: HOUR_MS,
		});
		await interviews.addSnapshot({ interviewId: interview.id, ...TWO_SUM, takenAt: HOUR_MS });
		const sectionIds = interview.sections.map(({ id }) => id);

		await db.deleteFrom("applications").where("id", "=", applicationId).execute();

		expect(await interviews.get(interview.id)).toBeNull();
		expect(await interviews.sections(interview.id)).toEqual([]);
		expect(await interviews.notes(interview.id)).toEqual([]);
		expect(await interviews.code(interview.id)).toBeNull();
		expect(await interviews.snapshots(interview.id)).toEqual([]);
		const questions = await db
			.selectFrom("interviewQuestions")
			.select("id")
			.where("sectionId", "in", sectionIds)
			.execute();
		expect(questions).toEqual([]);
	});
});

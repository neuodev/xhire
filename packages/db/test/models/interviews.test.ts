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
import { times } from "remeda";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Interviews } from "@/models/interviews";
import {
	CALL_HOLD_MS,
	type InterviewEvaluation,
	MAX_CODE_LENGTH,
	MAX_SOLUTION_NOTES_LENGTH,
	type NewInterview,
	START_GRACE_MS,
	type TechnicalReport,
} from "@/schemas/interviews";

/** The model under test. */
const interviews = new Interviews();

/** An hour, in ms. */
const HOUR_MS = 3_600_000;

/** A minute, in ms. */
const MINUTE_MS = 60_000;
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
	const sections = await interviews.readSections(interviewId);
	const question = sections
		.flatMap(({ questions }) => questions)
		.find(({ id }) => id === questionId);
	if (question === undefined) throw new Error(`No question ${questionId}`);
	const { status, startedAt, endedAt, recap, heard } = question;
	return { status, startedAt, endedAt, recap, heard };
}

/** What the agent heard of an answered question. */
const ANSWERED = {
	recap: "Led the refunds rewrite himself, with one other engineer.",
	heard: [{ point: "Their own part in it.", shown: true }],
};

/** Why the agent skipped a question it never asked. */
const UNASKED = { recap: "Skipped: time was short for an if-time question.", heard: [] };

/** Code a candidate writes. */
const TWO_SUM = { language: "python", code: "def two_sum(nums):" } as const;
/** TWO_SUM with its target added. */
const TARGET = { language: "python", code: "def two_sum(nums, target):" } as const;

describe("Interviews' code", () => {
	it("saves the code, keeping the newest save, and has none before", async () => {
		const interviewId = await technical();
		expect(await interviews.readCode(interviewId)).toBeNull();

		await interviews.saveCode({ interviewId, ...TARGET, savedAt: 2 });
		await interviews.saveCode({ interviewId, ...TWO_SUM, savedAt: 1 });

		expect(await interviews.readCode(interviewId)).toEqual({ interviewId, ...TARGET, savedAt: 2 });
	});

	it("keeps each language's code, the one saved last open", async () => {
		const interviewId = await technical();
		const go = { language: "go", code: "func twoSum() {}" } as const;

		await interviews.saveCode({ interviewId, ...TWO_SUM, savedAt: 1 });
		await interviews.saveCode({ interviewId, ...go, savedAt: 2 });

		expect(await interviews.readCodes(interviewId)).toEqual([
			{ interviewId, ...go, savedAt: 2 },
			{ interviewId, ...TWO_SUM, savedAt: 1 },
		]);
		expect(await interviews.readCode(interviewId)).toEqual({ interviewId, ...go, savedAt: 2 });

		await interviews.saveCode({ interviewId, ...TARGET, savedAt: 3 });

		expect(await interviews.readCode(interviewId)).toEqual({ interviewId, ...TARGET, savedAt: 3 });
	});

	it("takes code in SQL, which the tables leave to CodeSchema", async () => {
		const interviewId = await technical();
		const sql = { language: "sql", code: "SELECT name FROM employees;" } as const;

		await interviews.saveCode({ interviewId, ...sql, savedAt: 40 });

		expect(await interviews.readCode(interviewId)).toEqual({ interviewId, ...sql, savedAt: 40 });
	});

	it("never moves a language's saved code back to an older save", async () => {
		const interviewId = await technical();

		await interviews.saveCode({ interviewId, ...TARGET, savedAt: 50 });
		await interviews.saveCode({ interviewId, ...TWO_SUM, savedAt: 10 });

		expect(await interviews.readCode(interviewId)).toMatchObject({ ...TARGET, savedAt: 50 });
	});

	it("keeps each interview's code apart", async () => {
		const [mine, theirs] = await Promise.all([technical(), technical()]);

		await interviews.saveCode({ interviewId: mine, ...TWO_SUM, savedAt: 5 });
		await interviews.saveCode({ interviewId: theirs, ...TARGET, savedAt: 6 });

		expect(await interviews.readCode(mine)).toMatchObject(TWO_SUM);
		expect(await interviews.readCode(theirs)).toMatchObject(TARGET);
	});

	it("keeps no code past MAX_CODE_LENGTH", async () => {
		const interviewId = await technical();
		const long = { language: "python", code: "x".repeat(MAX_CODE_LENGTH + 1) } as const;

		await expect(interviews.saveCode({ interviewId, ...long, savedAt: 1 })).rejects.toThrow();
		expect(await interviews.readCode(interviewId)).toBeNull();
	});

	it("keeps no code for an interview it does not hold", async () => {
		const interviewId = newInterviewId();

		await expect(interviews.saveCode({ interviewId, ...TWO_SUM, savedAt: 1 })).rejects.toThrow();
		expect(await interviews.readCode(interviewId)).toBeNull();
	});
});

describe("solutions", () => {
	/** A naive solution, judged in full. */
	const NAIVE = {
		...TWO_SUM,
		approach: "naive",
		time: "O(n^2)",
		space: "O(1)",
		status: "working",
		notes: "Checked every pair; named the cost unprompted.",
	} as const;

	/** An optimized solution, with nothing judged. */
	const OPTIMIZED = {
		...TARGET,
		approach: "optimized",
		time: null,
		space: null,
		status: null,
		notes: null,
	} as const;

	it("keeps each approach's solution, naive first, whatever order they came in", async () => {
		const interviewId = await technical();

		await interviews.saveSolution({ interviewId, ...OPTIMIZED, savedAt: 2 });
		await interviews.saveSolution({ interviewId, ...NAIVE, savedAt: 1 });

		expect(await interviews.readSolutions(interviewId)).toEqual([
			{ interviewId, ...NAIVE, savedAt: 1 },
			{ interviewId, ...OPTIMIZED, savedAt: 2 },
		]);
	});

	it("replaces an approach's solution with the one saved again", async () => {
		const interviewId = await technical();
		const fixed = {
			...NAIVE,
			language: "go",
			code: "func twoSum() {}",
			status: "incomplete",
		} as const;

		await interviews.saveSolution({ interviewId, ...NAIVE, savedAt: 1 });
		await interviews.saveSolution({ interviewId, ...fixed, savedAt: 2 });

		expect(await interviews.readSolutions(interviewId)).toEqual([
			{ interviewId, ...fixed, savedAt: 2 },
		]);
	});

	it("keeps each interview's solutions apart", async () => {
		const [mine, theirs] = await Promise.all([technical(), technical()]);

		await interviews.saveSolution({ interviewId: mine, ...NAIVE, savedAt: 1 });

		expect(await interviews.readSolutions(theirs)).toEqual([]);
	});

	it.each([
		["an unknown approach", { approach: "brute-force" }],
		["an unknown status", { status: "partial" }],
		["an empty complexity", { time: "" }],
		["notes past their limit", { notes: "x".repeat(MAX_SOLUTION_NOTES_LENGTH + 1) }],
		["code past MAX_CODE_LENGTH", { code: "x".repeat(MAX_CODE_LENGTH + 1) }],
	])("keeps no solution with %s", async (_, wrong) => {
		const interviewId = await technical();

		await expect(
			Reflect.apply(interviews.saveSolution, interviews, [
				{ interviewId, ...NAIVE, ...wrong, savedAt: 1 },
			]),
		).rejects.toThrow();
		expect(await interviews.readSolutions(interviewId)).toEqual([]);
	});

	it("keeps no solution for an interview it does not hold", async () => {
		const interviewId = newInterviewId();

		await expect(interviews.saveSolution({ interviewId, ...NAIVE, savedAt: 1 })).rejects.toThrow();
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
			openedAt: null,
			joinedAt: null,
			rejoinedAt: null,
			startedAt: null,
			leftAt: null,
			endedAt: null,
			endReason: null,
			video: null,
		});
		expect(await interviews.readSections(interview.id)).toHaveLength(2);
	});

	it("writes the plan's sections and their questions, in order, every question pending", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);

		await interviews.invite(interview);

		const pending = { status: "pending", startedAt: null, endedAt: null, recap: null, heard: null };
		expect(await interviews.readSections(interview.id)).toEqual(
			interview.sections.map(({ questions, ...section }) => ({
				...section,
				interviewId: interview.id,
				questions: questions.map((asked) => ({ ...asked, sectionId: section.id, ...pending })),
			})),
		);
	});

	/**
	 * 30 sections × 4 columns = 120 parameters, and 12 questions × 15 columns = 180: each more
	 * than one statement binds on D1 (100).
	 */
	it("writes a plan of more sections and questions than one statement binds", async () => {
		const applied = await application();
		const asked = times(12, (position) => question(position, `Question ${position}?`));
		const interview: NewInterview = {
			...invitation(applied.applicationId),
			sections: times(30, (position) => ({
				id: newSectionId(),
				name: `section-${position}`,
				position,
				questions: position === 0 ? asked : [],
			})),
		};

		await interviews.invite(interview);

		const read = await interviews.readSections(interview.id);
		expect(read).toHaveLength(30);
		expect(read.at(0)?.questions.map((written) => written.id)).toEqual(
			asked.map((written) => written.id),
		);
	});

	it("keeps the lines a question shows and what they really do, for the technical interview", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		const shown = {
			...question(0, "What happens to the tokens after an hour?"),
			code: { path: "src/limiter.ts", from: 1, to: 3 },
			truth: "Tokens grow by the gap times the rate, with no cap.",
		};
		const [first] = interview.sections;
		if (first === undefined) throw new Error("the invitation has a section");

		await interviews.invite({ ...interview, sections: [{ ...first, questions: [shown] }] });

		const [read] = await interviews.readSections(interview.id);
		expect(read?.questions.at(0)).toMatchObject({ code: shown.code, truth: shown.truth });
	});

	it("fails to read a question whose lines are not the shape a question shows", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await db
			.updateTable("interviewQuestions")
			.set({ code: JSON.stringify({ path: "src/limiter.ts" }) })
			.where("id", "=", questionAt(interview, 0, 0))
			.execute();

		await expect(interviews.readSections(interview.id)).rejects.toThrow();
	});

	it("fails to read a question whose follow-ups are not JSON", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await db
			.updateTable("interviewQuestions")
			.set({ followUps: "Why that way?" })
			.where("id", "=", questionAt(interview, 0, 0))
			.execute();

		await expect(interviews.readSections(interview.id)).rejects.toThrow("json");
	});

	it("invites to one interview of each kind per application, writing nothing of a second", async () => {
		const { applicationId } = await application();
		await interviews.invite(invitation(applicationId));
		const second = invitation(applicationId);

		await expect(interviews.invite(second)).rejects.toThrow();

		expect(await interviews.readSections(second.id)).toEqual([]);
		await interviews.invite({ ...invitation(applicationId), kind: "technical" });
	});

	it("invites to an interview with no sections yet", async () => {
		const { applicationId } = await application();
		const interview = { ...invitation(applicationId), sections: [] };

		await interviews.invite(interview);

		expect(await interviews.get(interview.id)).toMatchObject({ status: "invited" });
		expect(await interviews.readSections(interview.id)).toEqual([]);
	});

	it("keeps an interview's video", async () => {
		const { applicationId } = await application();
		const { id } = invitation(applicationId);
		await interviews.invite({ ...invitation(applicationId), id });

		await interviews.saveVideo({ id, video: "final.mp4" });

		expect(await interviews.get(id)).toMatchObject({ video: "final.mp4" });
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

	it("marks an invited interview dormant once it has run out, but never one already completed", async () => {
		const applied = await application();
		const lapsing = invitation(applied.applicationId);
		await interviews.invite(lapsing);

		const dormant = await interviews.markDormant({ id: lapsing.id, endedAt: lapsing.expiresAt });

		expect(dormant).toBe(true);
		expect(await interviews.get(lapsing.id)).toMatchObject({
			status: "dormant",
			endedAt: lapsing.expiresAt,
			endReason: null,
		});

		const other = await application();
		const completed = invitation(other.applicationId);
		await interviews.invite(completed);
		await interviews.end({ id: completed.id, reason: "covered", endedAt: HOUR_MS });
		const again = await interviews.markDormant({ id: completed.id, endedAt: completed.expiresAt });
		await interviews.end({ id: lapsing.id, reason: "covered", endedAt: WEEK_MS });

		expect(again).toBe(false);
		expect(await interviews.get(completed.id)).toMatchObject({ status: "completed" });
		expect(await interviews.get(lapsing.id)).toMatchObject({ status: "dormant" });
	});

	it("marks no interview dormant while it has time left, as a join may have moved its expiry", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const lateJoin = interview.expiresAt - HOUR_MS;
		await interviews.join({ id: interview.id, now: lateJoin });

		const dormant = await interviews.markDormant({
			id: interview.id,
			endedAt: interview.expiresAt,
		});

		expect(dormant).toBe(false);
		expect(await interviews.get(interview.id)).toMatchObject({ status: "invited" });
	});

	it("ends an interview only if its time has run out, as a join may have moved it", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const closing = {
			id: interview.id,
			reason: "candidate-left",
			endedAt: interview.expiresAt,
		} as const;

		await interviews.join({ id: interview.id, now: interview.expiresAt - HOUR_MS });
		expect(await interviews.endIfExpired(closing)).toBe(false);
		expect(await interviews.get(interview.id)).toMatchObject({ status: "invited" });

		const later = { ...closing, endedAt: interview.expiresAt + 2 * HOUR_MS };
		expect(await interviews.endIfExpired(later)).toBe(true);
		expect(await interviews.get(interview.id)).toMatchObject({
			status: "completed",
			endReason: "candidate-left",
			endedAt: later.endedAt,
		});

		expect(await interviews.endIfExpired(later)).toBe(false);
	});

	it("marks them gone, unless they connected since it looked", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await interviews.join({ id: interview.id, now: HOUR_MS });
		await interviews.markLeft({ id: interview.id, leftAt: 2 * HOUR_MS });
		expect(await interviews.get(interview.id)).toMatchObject({ leftAt: 2 * HOUR_MS });

		await interviews.join({ id: interview.id, now: 3 * HOUR_MS });
		await interviews.markLeft({ id: interview.id, leftAt: 2 * HOUR_MS + 1 });
		expect(await interviews.get(interview.id)).toMatchObject({ leftAt: null });
	});

	it("marks no one gone from an interview over, and one never connected is gone as any other", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await interviews.markLeft({ id: interview.id, leftAt: HOUR_MS });
		expect(await interviews.get(interview.id)).toMatchObject({ leftAt: HOUR_MS });

		await interviews.end({ id: interview.id, reason: "covered", endedAt: 2 * HOUR_MS });
		await interviews.markLeft({ id: interview.id, leftAt: 3 * HOUR_MS });
		expect(await interviews.get(interview.id)).toMatchObject({ leftAt: HOUR_MS });
	});

	it("keeps the first time the page was opened, of an invited interview only", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await interviews.markOpened({ id: interview.id, openedAt: HOUR_MS });
		await interviews.markOpened({ id: interview.id, openedAt: 2 * HOUR_MS });

		expect(await interviews.get(interview.id)).toMatchObject({ openedAt: HOUR_MS });

		const other = await application();
		const dormant = invitation(other.applicationId);
		await interviews.invite(dormant);
		await interviews.markDormant({ id: dormant.id, endedAt: dormant.expiresAt });
		await interviews.markOpened({ id: dormant.id, openedAt: dormant.expiresAt });

		expect(await interviews.get(dormant.id)).toMatchObject({ openedAt: null });
	});

	it("joins, keeping the first connect and the latest one, and clearing that they left", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		expect(await interviews.join({ id: interview.id, now: HOUR_MS })).toBe(true);
		expect(await interviews.get(interview.id)).toMatchObject({
			joinedAt: HOUR_MS,
			rejoinedAt: null,
		});

		await db
			.updateTable("interviews")
			.set({ leftAt: 2 * HOUR_MS })
			.where("id", "=", interview.id)
			.execute();

		expect(await interviews.join({ id: interview.id, now: 3 * HOUR_MS })).toBe(true);
		expect(await interviews.get(interview.id)).toMatchObject({
			joinedAt: HOUR_MS,
			rejoinedAt: 3 * HOUR_MS,
			leftAt: null,
		});
	});

	it("holds the invitation open for the call, and never shortens it", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await interviews.join({ id: interview.id, now: HOUR_MS });
		expect(await interviews.get(interview.id)).toMatchObject({ expiresAt: interview.expiresAt });

		const nearly = interview.expiresAt - HOUR_MS;
		await interviews.join({ id: interview.id, now: nearly });
		expect(await interviews.get(interview.id)).toMatchObject({ expiresAt: nearly + CALL_HOLD_MS });
	});

	it("joins nothing past its expiry, nor once it is over", async () => {
		const applied = await application();
		const late = invitation(applied.applicationId);
		await interviews.invite(late);

		expect(await interviews.join({ id: late.id, now: late.expiresAt })).toBe(false);
		expect(await interviews.get(late.id)).toMatchObject({ joinedAt: null });

		const other = await application();
		const ended = invitation(other.applicationId);
		await interviews.invite(ended);
		await interviews.end({ id: ended.id, reason: "covered", endedAt: HOUR_MS });

		expect(await interviews.join({ id: ended.id, now: 2 * HOUR_MS })).toBe(false);
		expect(await interviews.join({ id: newInterviewId(), now: HOUR_MS })).toBe(false);
	});

	it.each([
		["screening", 15],
		["technical", 60],
	] as const)(
		"refuses to join a %s interview once its %i minutes are talked",
		async (kind, minutes) => {
			const applied = await application();
			const interview = { ...invitation(applied.applicationId), kind };
			await interviews.invite(interview);
			await interviews.startQuestion({
				interviewId: interview.id,
				questionId: questionAt(interview, 0, 0),
				startedAt: 0,
			});
			const talk = (seen: number, part: string) =>
				interviews.saveSession({
					roomSid: `RM_${part}_${interview.id}`,
					interviewId: interview.id,
					openedAt: 0,
					seenAt: seen,
					closeReason: null,
				});

			/** All but the last ms, across two sessions: still time left. */
			await talk(60_000, "first");
			await talk(minutes * 60_000 - 60_000 - 1, "second");
			expect(await interviews.join({ id: interview.id, now: HOUR_MS })).toBe(true);

			/** The last ms: used up, whatever the invitation says. */
			await talk(1, "third");
			expect(await interviews.join({ id: interview.id, now: 2 * HOUR_MS })).toBe(false);
			expect(await interviews.get(interview.id)).toMatchObject({ rejoinedAt: null });
		},
	);

	it("lets the candidate join again whatever was talked before the first question", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		/** 16 minutes in the call, the first question 3 minutes in: 13 of the 15 used. */
		await interviews.saveSession({
			roomSid: `RM_${interview.id}`,
			interviewId: interview.id,
			openedAt: 0,
			seenAt: 16 * MINUTE_MS,
			closeReason: null,
		});
		await interviews.startQuestion({
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			startedAt: 3 * MINUTE_MS,
		});

		expect(await interviews.join({ id: interview.id, now: HOUR_MS })).toBe(true);
	});

	it("starts the interview at its first question only, leaving a day to finish it", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const late = interview.expiresAt - HOUR_MS;

		await interviews.join({ id: interview.id, now: 1 });
		expect(await interviews.get(interview.id)).toMatchObject({ startedAt: null });

		await interviews.startQuestion({
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			startedAt: late,
		});
		expect(await interviews.get(interview.id)).toMatchObject({
			startedAt: late,
			expiresAt: late + START_GRACE_MS,
		});

		await interviews.startQuestion({
			interviewId: interview.id,
			questionId: questionAt(interview, 1, 0),
			startedAt: late + HOUR_MS,
		});
		expect(await interviews.get(interview.id)).toMatchObject({
			startedAt: late,
			expiresAt: late + START_GRACE_MS,
		});
	});

	it("leaves a start early enough as it is, and an expiry already far enough", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		await interviews.startQuestion({
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			startedAt: HOUR_MS,
		});

		expect(await interviews.get(interview.id)).toMatchObject({
			startedAt: HOUR_MS,
			expiresAt: interview.expiresAt,
		});
	});

	it("starts no interview by a question of another, or one finished unasked", async () => {
		const applied = await application();
		const mine = invitation(applied.applicationId);
		await interviews.invite(mine);
		const other = await application();
		const theirs = invitation(other.applicationId);
		await interviews.invite(theirs);

		await interviews.startQuestion({
			interviewId: mine.id,
			questionId: questionAt(theirs, 0, 0),
			startedAt: HOUR_MS,
		});
		expect(await interviews.get(mine.id)).toMatchObject({ startedAt: null });

		const scope = { interviewId: mine.id, questionId: questionAt(mine, 0, 0) };
		await interviews.finishQuestion({ ...scope, ...UNASKED, status: "skipped", endedAt: HOUR_MS });
		await interviews.startQuestion({ ...scope, startedAt: 2 * HOUR_MS });
		expect(await interviews.get(mine.id)).toMatchObject({ startedAt: null });
	});

	it("reads a new interview with every must question left, and nothing talked", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);

		expect(await interviews.readWithProgress(interview.id)).toEqual({
			id: interview.id,
			applicationId: applied.applicationId,
			kind: "screening",
			status: "invited",
			plan: interview.plan,
			invitedAt: interview.invitedAt,
			expiresAt: interview.expiresAt,
			openedAt: null,
			joinedAt: null,
			rejoinedAt: null,
			startedAt: null,
			leftAt: null,
			endedAt: null,
			endReason: null,
			video: null,
			mustLeft: 2,
			talkedMs: 0,
		});
	});

	it("counts only must questions not finished", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const scope = { interviewId: interview.id, endedAt: HOUR_MS };

		await interviews.startQuestion({
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			startedAt: 1,
		});
		expect(await interviews.readWithProgress(interview.id)).toMatchObject({ mustLeft: 2 });

		await interviews.finishQuestion({
			...scope,
			...ANSWERED,
			questionId: questionAt(interview, 0, 0),
			status: "done",
		});
		expect(await interviews.readWithProgress(interview.id)).toMatchObject({ mustLeft: 1 });

		await interviews.finishQuestion({
			...scope,
			...UNASKED,
			questionId: questionAt(interview, 1, 0),
			status: "skipped",
		});
		expect(await interviews.readWithProgress(interview.id)).toMatchObject({ mustLeft: 0 });
	});

	it("adds up the time talked across its own sessions only", async () => {
		const applied = await application();
		const mine = invitation(applied.applicationId);
		await interviews.invite(mine);
		const other = await application();
		const theirs = invitation(other.applicationId);
		await interviews.invite(theirs);
		const talk = { closeReason: null };
		for (const interview of [mine, theirs])
			await interviews.startQuestion({
				interviewId: interview.id,
				questionId: questionAt(interview, 0, 0),
				startedAt: 0,
			});

		await interviews.saveSession({
			...talk,
			roomSid: `RM_first_${mine.id}`,
			interviewId: mine.id,
			openedAt: 0,
			seenAt: 360_000,
		});
		await interviews.saveSession({
			...talk,
			roomSid: `RM_second_${mine.id}`,
			interviewId: mine.id,
			openedAt: 400_000,
			seenAt: 580_000,
		});
		await interviews.saveSession({
			...talk,
			roomSid: `RM_${theirs.id}`,
			interviewId: theirs.id,
			openedAt: 0,
			seenAt: 60_000,
		});

		expect(await interviews.readWithProgress(mine.id)).toMatchObject({ talkedMs: 540_000 });
		expect(await interviews.readWithProgress(theirs.id)).toMatchObject({ talkedMs: 60_000 });
	});

	it("counts the time talked from the first question on, and none before it", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const session = (part: string, openedAt: number, seenAt: number) =>
			interviews.saveSession({
				roomSid: `RM_${part}_${interview.id}`,
				interviewId: interview.id,
				openedAt,
				seenAt,
				closeReason: null,
			});

		/** Not started: a 4-minute call counts nothing. */
		await session("dropped", 0, 4 * MINUTE_MS);
		expect(await interviews.readWithProgress(interview.id)).toMatchObject({ talkedMs: 0 });
		expect(await interviews.readTalkedMs(interview.id)).toBe(0);

		/**
		 * Started at minute 7, in a call from minute 5 to 12, then a call from 20 to 27: the dropped
		 * call counts 0, never less, the second 12 − 7 = 5, the third 7, so 12 minutes.
		 */
		await session("started", 5 * MINUTE_MS, 12 * MINUTE_MS);
		await session("again", 20 * MINUTE_MS, 27 * MINUTE_MS);
		await interviews.startQuestion({
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			startedAt: 7 * MINUTE_MS,
		});
		expect(await interviews.readWithProgress(interview.id)).toMatchObject({
			talkedMs: 12 * MINUTE_MS,
		});
		expect(await interviews.readTalkedMs(interview.id)).toBe(12 * MINUTE_MS);
	});

	it("throws reading the time talked of an interview it does not hold", async () => {
		await expect(interviews.readTalkedMs(newInterviewId())).rejects.toThrow();
	});

	it("reads nothing of an interview it does not hold", async () => {
		expect(await interviews.readWithProgress(newInterviewId())).toBeNull();
	});

	it("keeps a session from its start to its close, in order, the first moment kept", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const first = { roomSid: `RM_first_${interview.id}`, interviewId: interview.id, openedAt: 10 };
		const second = {
			roomSid: `RM_second_${interview.id}`,
			interviewId: interview.id,
			openedAt: 50,
		};

		expect(await interviews.readSessions(interview.id)).toEqual([]);

		await interviews.saveSession({ ...second, seenAt: 50, closeReason: null });
		await interviews.saveSession({ ...first, seenAt: 10, closeReason: null });
		await interviews.saveSession({ ...first, openedAt: 20, seenAt: 40, closeReason: null });

		expect(await interviews.readSessions(interview.id)).toEqual([
			{ ...first, seenAt: 40, closeReason: null },
			{ ...second, seenAt: 50, closeReason: null },
		]);
	});

	it("keeps a closed session as it closed, whatever heartbeat comes late", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const session = { roomSid: `RM_${interview.id}`, interviewId: interview.id, openedAt: 10 };

		await interviews.saveSession({
			...session,
			seenAt: 40,
			closeReason: "participant-disconnected",
		});
		await interviews.saveSession({ ...session, seenAt: 70, closeReason: null });

		expect(await interviews.readSessions(interview.id)).toEqual([
			{ ...session, seenAt: 40, closeReason: "participant-disconnected" },
		]);
	});

	it("finds the application's interview of a kind, or none before the invitation", async () => {
		const { applicationId } = await application();

		expect(await interviews.readByKind({ applicationId, kind: "screening" })).toBeNull();

		const interview = invitation(applicationId);
		await interviews.invite(interview);
		expect(await interviews.readByKind({ applicationId, kind: "screening" })).toMatchObject({
			id: interview.id,
			status: "invited",
		});
		expect(await interviews.readByKind({ applicationId, kind: "technical" })).toBeNull();
	});

	it("starts a pending question of the interview, keeping the first moment it was asked", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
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
		const applied = await application();
		const interview = invitation(applied.applicationId);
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
		const applied = await application();
		const interview = invitation(applied.applicationId);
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
		const applied = await application();
		const mine = invitation(applied.applicationId);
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
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const about = {
			id: newNoteId(),
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			text: "Led the refunds rewrite himself; the team was two people.",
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

		expect(await interviews.readNotes(interview.id)).toEqual([whole, about]);
	});

	it("keeps no note about a question of another interview", async () => {
		const applied = await application();
		const mine = invitation(applied.applicationId);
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
		expect(await interviews.readNotes(mine.id)).toEqual([]);
	});

	it("finds no interview by an id it does not hold", async () => {
		expect(await interviews.get(newInterviewId())).toBeNull();
	});

	it("goes with its application, its sections, questions, notes, sessions and code with it", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		await interviews.addNote({
			id: newNoteId(),
			interviewId: interview.id,
			questionId: questionAt(interview, 0, 0),
			text: "Led the refunds rewrite.",
			createdAt: HOUR_MS,
		});
		await interviews.saveCode({ interviewId: interview.id, ...TWO_SUM, savedAt: HOUR_MS });
		await interviews.saveSession({
			roomSid: `RM_${interview.id}`,
			interviewId: interview.id,
			openedAt: 1,
			seenAt: 2,
			closeReason: null,
		});
		const sectionIds = interview.sections.map(({ id }) => id);

		await db.deleteFrom("applications").where("id", "=", applied.applicationId).execute();

		expect(await interviews.get(interview.id)).toBeNull();
		expect(await interviews.readSessions(interview.id)).toEqual([]);
		expect(await interviews.readSections(interview.id)).toEqual([]);
		expect(await interviews.readNotes(interview.id)).toEqual([]);
		expect(await interviews.readCode(interview.id)).toBeNull();
		const questions = await db
			.selectFrom("interviewQuestions")
			.select("id")
			.where("sectionId", "in", sectionIds)
			.execute();
		expect(questions).toEqual([]);
	});
});

/** How a call went: all it set out to ask, in 9 minutes, one transcript read. */
const SUMMARY = {
	reason: "covered",
	must: { done: 2, total: 2 },
	talkedMs: 540_000,
	transcripts: { read: 1, lost: 0 },
} as const;

/** An evaluation of the interview by the first version, Clef having answered. */
function evaluationOf(interview: NewInterview): InterviewEvaluation {
	return {
		interviewId: interview.id,
		version: 1,
		report: {
			skipped: null,
			summary: SUMMARY,
			answers: { experience: { concrete: 0.75, general: 0.25 } },
			prompt: `prompts/${interview.applicationId}/interviews/${interview.id}/evaluation.txt`,
		},
		createdAt: HOUR_MS,
	};
}

describe("Interviews' readHeld", () => {
	it("reads nothing before the invitation", async () => {
		const { applicationId } = await application();

		expect(await interviews.readHeld({ applicationId, kind: "screening" })).toBeNull();
	});

	it("reads what the interview left: its sections, notes, sessions, time talked and report", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		const note = {
			id: newNoteId(),
			interviewId: interview.id,
			questionId: null,
			text: "Asked to switch to English halfway.",
			createdAt: HOUR_MS,
		};
		await interviews.addNote(note);
		await interviews.saveEvaluation(evaluationOf(interview));

		const held = await interviews.readHeld({ applicationId, kind: "screening" });

		expect(held).toEqual({
			interview: expect.objectContaining({ id: interview.id, kind: "screening" }),
			sections: await interviews.readSections(interview.id),
			notes: [note],
			sessions: [],
			talkedMs: 0,
			solutions: [],
			report: evaluationOf(interview).report,
		});
		expect(held?.sections.map((section) => section.name)).toEqual([
			"resume-walkthrough",
			"culture-fit",
		]);
	});

	it("reads no report before the evaluation", async () => {
		const { applicationId } = await application();
		await interviews.invite(invitation(applicationId));

		const held = await interviews.readHeld({ applicationId, kind: "screening" });

		expect(held?.report).toBeNull();
	});
});

describe("Interviews' evaluation", () => {
	it("is null until the evaluation ran, then reads back as it was saved", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		expect(await interviews.readEvaluation(interview.id)).toBeNull();

		await interviews.saveEvaluation(evaluationOf(interview));

		expect(await interviews.readEvaluation(interview.id)).toEqual(evaluationOf(interview));
	});

	it("replaces an earlier evaluation of the interview, so evaluating again never duplicates", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const again: InterviewEvaluation = {
			...evaluationOf(interview),
			version: 2,
			report: { skipped: "no-transcript", summary: SUMMARY, answers: {}, prompt: null },
			createdAt: 2 * HOUR_MS,
		};

		await interviews.saveEvaluation(evaluationOf(interview));
		await interviews.saveEvaluation(again);

		expect(await interviews.readEvaluation(interview.id)).toEqual(again);
		const rows = await db
			.selectFrom("interviewEvaluations")
			.selectAll()
			.where("interviewId", "=", interview.id)
			.execute();
		expect(rows).toHaveLength(1);
	});

	it("keeps each interview's evaluation apart", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		const other: NewInterview = { ...invitation(applied.applicationId), kind: "technical" };
		await interviews.invite(interview);
		await interviews.invite(other);

		await interviews.saveEvaluation(evaluationOf(interview));

		expect(await interviews.readEvaluation(other.id)).toBeNull();
	});

	it("refuses a report outside its schema, saving nothing", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		const saved = evaluationOf(interview);

		await expect(
			interviews.saveEvaluation({
				...saved,
				report: {
					skipped: null,
					summary: { ...SUMMARY, talkedMs: -1 },
					answers: {},
					prompt: null,
				},
			}),
		).rejects.toThrow();

		expect(await interviews.readEvaluation(interview.id)).toBeNull();
	});

	it("saves a technical interview's report, with a prompt per half", async () => {
		const applied = await application();
		const interview: NewInterview = { ...invitation(applied.applicationId), kind: "technical" };
		await interviews.invite(interview);
		const evaluation: InterviewEvaluation = {
			interviewId: interview.id,
			version: 1,
			report: {
				skipped: null,
				summary: { ...SUMMARY, handover: false, approaches: [] },
				answers: { understanding: { accurate: 0.75, partial: 0.25 } },
				prompts: { review: "applications/…/evaluation/review/prompt.txt", coding: null },
			},
			createdAt: HOUR_MS,
		};

		await interviews.saveEvaluation(evaluation);

		expect(await interviews.readEvaluation(interview.id)).toEqual(evaluation);
	});

	it("reads the screening interview's report by its application, and nothing before it", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		const technical: NewInterview = { ...invitation(applied.applicationId), kind: "technical" };
		await interviews.invite(interview);
		await interviews.invite(technical);
		expect(await interviews.screeningReport(applied.applicationId)).toBeNull();

		await interviews.saveEvaluation(evaluationOf(technical));
		expect(await interviews.screeningReport(applied.applicationId)).toBeNull();

		await interviews.saveEvaluation(evaluationOf(interview));
		expect(await interviews.screeningReport(applied.applicationId)).toEqual(
			evaluationOf(interview).report,
		);
	});

	it("reads the technical interview's report by its application, and nothing before it", async () => {
		const applied = await application();
		const screening = invitation(applied.applicationId);
		const technical: NewInterview = { ...invitation(applied.applicationId), kind: "technical" };
		await interviews.invite(screening);
		await interviews.invite(technical);
		expect(await interviews.technicalReport(applied.applicationId)).toBeNull();

		await interviews.saveEvaluation(evaluationOf(screening));
		expect(await interviews.technicalReport(applied.applicationId)).toBeNull();

		const report: TechnicalReport = {
			skipped: null,
			summary: { ...SUMMARY, handover: true, approaches: ["naive"] },
			answers: { understanding: { accurate: 0.75, partial: 0.25 } },
			prompts: { review: "applications/…/evaluation/review/prompt.txt", coding: null },
		};
		await interviews.saveEvaluation({
			interviewId: technical.id,
			version: 1,
			report,
			createdAt: 1,
		});
		expect(await interviews.technicalReport(applied.applicationId)).toEqual(report);
	});

	it("goes with its interview", async () => {
		const applied = await application();
		const interview = invitation(applied.applicationId);
		await interviews.invite(interview);
		await interviews.saveEvaluation(evaluationOf(interview));

		await db.deleteFrom("interviews").where("id", "=", interview.id).execute();

		expect(await interviews.readEvaluation(interview.id)).toBeNull();
	});
});

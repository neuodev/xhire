import {
	type ApplicationId,
	ApplicationIdSchema,
	asInterviewId,
	INTERVIEW_MINUTES,
	type InterviewEndReason,
	type InterviewId,
	type InterviewKind,
	type InterviewQuestionId,
	InterviewQuestionIdSchema,
	type QuestionStatus,
	SOLUTION_APPROACHES,
} from "@xhire/common";
import { type SqlBool, sql } from "kysely";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { batch, chunked, db, type Tables } from "@/db";
import {
	CALL_HOLD_MS,
	FINISHED_STATUSES,
	type FinishedStatus,
	type HeardPoint,
	HeardPointSchema,
	type HeldInterview,
	type Interview,
	type InterviewCode,
	InterviewCodeSchema,
	type InterviewEvaluation,
	InterviewEvaluationSchema,
	type InterviewNote,
	InterviewNoteSchema,
	InterviewQuestionFieldsSchema,
	InterviewReportSchema,
	InterviewSchema,
	type InterviewSection,
	InterviewSectionSchema,
	type InterviewSession,
	InterviewSessionSchema,
	type InterviewSolution,
	InterviewSolutionSchema,
	type InterviewWithProgress,
	InterviewWithProgressSchema,
	type NewInterview,
	QuestionCodeSchema,
	type ScreeningReport,
	ScreeningReportSchema,
	START_GRACE_MS,
	type TechnicalReport,
	TechnicalReportSchema,
} from "@/schemas/interviews";

/**
 * The interviews candidates are invited to, and their plans as the call follows them. The
 * engine invites and closes them, each a step of the application workflow that Temporal
 * may retry, so each is safe to run again. Web marks how far the candidate got, as the page opens
 * and as they connect. The agent marks the questions, takes notes and keeps each session during
 * the call, may mark a question again after a dropped call, and ends the interview before telling
 * the workflow, so the end outlives a terminated run. In the technical interview, the
 * candidate's page saves their code as they type, and the agent saves their solutions.
 */

/** A minute, in ms. */
const MINUTE_MS = 60_000;

/**
 * The time an interview has across its sessions, in ms, as SQL reads it from the row's kind:
 *
 *   screening → 15 × 60,000 = 900,000
 *   technical → 60 × 60,000 = 3,600,000
 */
const TIME_LIMIT_MS = sql<number>`case kind when 'screening' then ${INTERVIEW_MINUTES.screening * MINUTE_MS} when 'technical' then ${INTERVIEW_MINUTES.technical * MINUTE_MS} end`;

/**
 * The time an interview has used, in ms, as SQL reads it for the row: what its sessions talked from
 * its first question on (started_at), summed. A session's time before the first question (the agent
 * greeting, the candidate getting ready, a voice that failed to speak) is the interview's, not the
 * candidate's, so none of it counts; nothing counts before the interview starts. The agent's clock,
 * the engine's out-of-time and the join guard all read this, so they agree:
 *
 *   started 10:03, one session 10:00 → 10:12                → 10:12 − 10:03 = 9 minutes
 *   started 10:03, sessions 10:00 → 10:05 and 10:20 → 10:27 → 2 + 7 = 9 minutes
 *   started 10:03, a session 10:00 → 10:02 then 10:03 on    → the first counts 0, never less
 *   not started, a session 10:00 → 10:04                   → 0
 */
const TALKED_MS = sql<number>`(select coalesce(sum(max(seen_at - max(opened_at, interviews.started_at), 0)), 0) from interview_sessions where interview_id = interviews.id and interviews.started_at is not null)`;

/**
 * The statuses a question may be finished from: done only once it was asked (InterviewQuestionSchema
 * wants a startedAt for it), skipped whether it was asked or not.
 */
const FINISHED_FROM: Record<FinishedStatus, QuestionStatus[]> = {
	done: ["in-progress"],
	skipped: ["pending", "in-progress"],
};

/** The model of the interviews, as the file's overview says. */
export class Interviews {
	/**
	 * Invites the candidate: the interview, `invited`, and its sections and their questions,
	 * pending, in one atomic batch. Inviting again with the same ids, as a retry does, changes
	 * nothing; a second interview of the same kind for the application fails, writing nothing.
	 */
	async invite({ sections, ...interview }: NewInterview): Promise<void> {
		/** The interview, with nothing of how far the candidate got. */
		const row = InterviewSchema.parse({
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

		/** Its sections, each under the interview. */
		const sectionRows = sections.map(({ id, name, position }) => ({
			id,
			interviewId: row.id,
			name,
			position,
		}));

		/** Their questions, each pending, under its section. */
		const questionRows = sections.flatMap(({ id: sectionId, questions }) =>
			questions.map((question) =>
				QuestionRowSchema.encode({
					...question,
					sectionId,
					recap: null,
					heard: null,
					status: "pending",
					startedAt: null,
					endedAt: null,
				}),
			),
		);
		await batch([
			db
				.insertInto("interviews")
				.values(row)
				.onConflict((conflict) => conflict.column("id").doNothing()),
			...insertSections(sectionRows),
			...insertQuestions(questionRows),
		]);
	}

	/**
	 * The agent ended the interview, for this reason: `completed`. Only an invited interview
	 * ends, so ending it again, or ending a dormant one, changes nothing.
	 */
	async end({
		id,
		reason,
		endedAt,
	}: {
		/** The interview. */
		id: InterviewId;
		/** Why it ended. */
		reason: InterviewEndReason;
		/** When, in ms since the epoch. */
		endedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "completed", endReason: reason, endedAt })
			.where("id", "=", asInterviewId(id))
			.where("status", "=", "invited")
			.execute();
	}

	/**
	 * Ends the interview only if its time to join has run out, for the engine to close one the candidate
	 * left: a conditional write, so one who joins as it closes cannot lose their call, as joining moves
	 * expiresAt. Whether it ended:
	 *
	 *   invited, past expiresAt          → completed, true
	 *   invited, expiresAt moved past it → unchanged, false
	 *   already completed, or dormant    → unchanged, false
	 */
	async endIfExpired({
		id,
		reason,
		endedAt,
	}: {
		/** The interview. */
		id: InterviewId;
		/** Why it ended. */
		reason: InterviewEndReason;
		/** When, in ms since the epoch. */
		endedAt: number;
	}): Promise<boolean> {
		const ended = await db
			.updateTable("interviews")
			.set({ status: "completed", endReason: reason, endedAt })
			.where("id", "=", asInterviewId(id))
			.where("status", "=", "invited")
			.where("expiresAt", "<=", endedAt)
			.returning("id")
			.executeTakeFirst();
		return ended !== undefined;
	}

	/**
	 * The interview's time to join ran out before it started: `dormant`, a conditional write as
	 * endIfExpired is. Whether it went dormant:
	 *
	 *   invited, past expiresAt          → dormant, true
	 *   invited, expiresAt moved past it → unchanged, false
	 *   already completed, or dormant    → unchanged, false
	 */
	async markDormant({
		id,
		endedAt,
	}: {
		/** The interview. */
		id: InterviewId;
		/** When, in ms since the epoch. */
		endedAt: number;
	}): Promise<boolean> {
		const dormant = await db
			.updateTable("interviews")
			.set({ status: "dormant", endedAt })
			.where("id", "=", asInterviewId(id))
			.where("status", "=", "invited")
			.where("expiresAt", "<=", endedAt)
			.returning("id")
			.executeTakeFirst();
		return dormant !== undefined;
	}

	/**
	 * The engine found the candidate gone, unless they connected since it looked: a connect clears
	 * leftAt, and this must not write it back over a call that has just begun.
	 *
	 *   last connected 10:00, found gone 10:30  → leftAt 10:30
	 *   last connected 10:31, found gone 10:30  → unchanged: they came back
	 */
	async markLeft({
		id,
		leftAt,
	}: {
		/** The interview. */
		id: InterviewId;
		/** When they were found gone, in ms since the epoch. */
		leftAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ leftAt })
			.where("id", "=", asInterviewId(id))
			.where("status", "=", "invited")
			.where(sql<boolean>`coalesce(rejoined_at, joined_at, 0) <= ${leftAt}`)
			.execute();
	}

	/** Keeps the key of the interview's final video: the same, however often it is saved. */
	async saveVideo({
		id,
		video,
	}: {
		/** The interview. */
		id: InterviewId;
		/** Its final video's key in the bucket: applications/<application id>/interviews/<kind>/final.mp4. */
		video: string;
	}): Promise<void> {
		await db.updateTable("interviews").set({ video }).where("id", "=", asInterviewId(id)).execute();
	}

	/**
	 * The candidate opened the interview's page: the first time is kept, and only an invited
	 * interview counts it. It tells only how far they got, so nothing is woken for it.
	 */
	async markOpened({
		id,
		openedAt,
	}: {
		/** The interview. */
		id: InterviewId;
		/** When, in ms since the epoch. */
		openedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ openedAt })
			.where("id", "=", asInterviewId(id))
			.where("status", "=", "invited")
			.where("openedAt", "is", null)
			.execute();
	}

	/**
	 * The candidate connects to the call, in one conditional write, which is what settles a race with
	 * the engine closing the interview: either this finds it closed and says so, or the engine finds
	 * expiresAt moved. It holds the invitation open for the call (CALL_HOLD_MS), and clears leftAt, as
	 * they are back. Whether it joined; false once it is over, past its expiresAt, or its time is used up
	 * across its sessions (TALKED_MS, from its first question on), which the engine ends at its next look:
	 *
	 *   first connect at 10:00, ends in 5 days        → joinedAt 10:00, expiresAt unchanged, true
	 *   again at 11:00, ends at 11:30                 → rejoinedAt 11:00, expiresAt 13:00, true
	 *   completed, or past expiresAt                  → unchanged, false
	 *   screening, talked 6 minutes, then 3           → 9 of 15 used, true
	 *   screening, talked 15 minutes in all           → unchanged, false
	 *   screening, 16 minutes in calls, 3 before its first question → 13 of 15 used, true
	 */
	async join({
		id,
		now,
	}: {
		/** The interview. */
		id: InterviewId;
		/** When they connect, in ms since the epoch. */
		now: number;
	}): Promise<boolean> {
		const joined = await db
			.updateTable("interviews")
			.set({
				joinedAt: sql<number>`coalesce(joined_at, ${now})`,
				rejoinedAt: sql<number | null>`case when joined_at is null then null else ${now} end`,
				leftAt: null,
				expiresAt: sql<number>`max(expires_at, ${now + CALL_HOLD_MS})`,
			})
			.where("id", "=", asInterviewId(id))
			.where("status", "=", "invited")
			.where("expiresAt", ">", now)
			.where(sql<SqlBool>`${TALKED_MS} < ${TIME_LIMIT_MS}`)
			.returning("id")
			.executeTakeFirst();
		return joined !== undefined;
	}

	/** The application's interview of this kind; null before the candidate is invited to one. */
	async readByKind({
		applicationId,
		kind,
	}: {
		/** The application. */
		applicationId: ApplicationId;
		/** Screening or technical. */
		kind: InterviewKind;
	}): Promise<Interview | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("kind", "=", kind)
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewSchema.parse(row);
	}

	/**
	 * What the application's interview of this kind left, as the recruiter's page and tools read it:
	 * the interview, its sections, notes, sessions, time talked, solutions and what evaluating it
	 * found; null before the candidate is invited to one. The caller has checked the application
	 * belongs to the organization (Applications.viewForOrg): this reads by its id alone.
	 */
	async readHeld({
		applicationId,
		kind,
	}: {
		/** The application. */
		applicationId: ApplicationId;
		/** Screening or technical. */
		kind: InterviewKind;
	}): Promise<HeldInterview | null> {
		const interview = await this.readByKind({ applicationId, kind });
		if (interview === null) return null;

		/** Everything else it left, read at once by its id. */
		const [sections, notes, sessions, talkedMs, solutions, evaluation] = await Promise.all([
			this.readSections(interview.id),
			this.readNotes(interview.id),
			this.readSessions(interview.id),
			this.readTalkedMs(interview.id),
			this.readSolutions(interview.id),
			this.readEvaluation(interview.id),
		]);
		const report = evaluation === null ? null : evaluation.report;
		return { interview, sections, notes, sessions, talkedMs, solutions, report };
	}

	/** The interview; null when there is none with this id. */
	async get(id: InterviewId): Promise<Interview | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll()
			.where("id", "=", asInterviewId(id))
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewSchema.parse(row);
	}

	/** The interview's sections in order, each with its questions in order; none for no plan. */
	async readSections(interviewId: InterviewId): Promise<InterviewSection[]> {
		const id = asInterviewId(interviewId);

		/** Both in order: sections by their place, questions by theirs within a section. */
		const [sections, questions] = await Promise.all([
			db
				.selectFrom("interviewSections")
				.selectAll()
				.where("interviewId", "=", id)
				.orderBy("position")
				.execute(),
			db
				.selectFrom("interviewQuestions")
				.innerJoin("interviewSections", "interviewSections.id", "interviewQuestions.sectionId")
				.selectAll("interviewQuestions")
				.where("interviewSections.interviewId", "=", id)
				.orderBy("interviewQuestions.position")
				.execute(),
		]);
		return sections.map((section) =>
			InterviewSectionSchema.parse({
				...section,
				questions: questions
					.filter(({ sectionId }) => sectionId === section.id)
					.map((row) => QuestionRowSchema.decode(row)),
			}),
		);
	}

	/**
	 * The interview, with how far it got, in one query: its must questions not finished, and the time
	 * talked across its sessions from its first question on (TALKED_MS). Null when there is none with
	 * this id. Done or skipped count as finished, and an if-time question never counts:
	 *
	 *   two must questions, one done, one in progress; talked 6 minutes, then 3
	 *   → { status: "invited", mustLeft: 1, talkedMs: 360,000 + 180,000 = 540,000, … }
	 *   a session of 9 minutes, the first question 3 minutes in → { talkedMs: 360,000, … }
	 *   no question, no session → { mustLeft: 0, talkedMs: 0, … }
	 */
	async readWithProgress(id: InterviewId): Promise<InterviewWithProgress | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll("interviews")
			.select((eb) => [
				eb
					.selectFrom("interviewQuestions")
					.innerJoin("interviewSections", "interviewSections.id", "interviewQuestions.sectionId")
					.select((inner) => inner.fn.countAll<number>().as("left"))
					.whereRef("interviewSections.interviewId", "=", "interviews.id")
					.where("interviewQuestions.priority", "=", "must")
					.where("interviewQuestions.status", "not in", FINISHED_STATUSES)
					.as("mustLeft"),
				TALKED_MS.as("talkedMs"),
			])
			.where("id", "=", asInterviewId(id))
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewWithProgressSchema.parse(row);
	}

	/**
	 * The time the interview's sessions talked from its first question on, in ms (TALKED_MS), for a
	 * reader that holds the interview already. Throws for an interview it does not hold:
	 *
	 *   started 10:03, sessions 10:00 → 10:05 and 10:20 → 10:27 → 2 + 7 = 9 minutes, 540,000
	 *   not started, a session 10:00 → 10:04                   → 0
	 */
	async readTalkedMs(id: InterviewId): Promise<number> {
		const row = await db
			.selectFrom("interviews")
			.select(TALKED_MS.as("talkedMs"))
			.where("id", "=", asInterviewId(id))
			.executeTakeFirstOrThrow();
		return row.talkedMs;
	}

	/**
	 * The agent asks the question: in progress from `startedAt`. Only a pending question of this
	 * interview starts, so asking it again after a dropped call keeps the first moment, and a
	 * finished one stays finished.
	 *
	 * The first question to start also starts the interview, in the same batch: startedAt is set, and
	 * at least START_GRACE_MS is left to finish it:
	 *
	 *   first question, on day 1 of 7   → interview started, expiresAt unchanged
	 *   first question, on day 6.9 of 7 → interview started, expiresAt day 7.9
	 *   any question after              → the interview stays as it is
	 */
	async startQuestion({
		interviewId,
		questionId,
		startedAt,
	}: {
		/** The interview. */
		interviewId: InterviewId;
		/** The question, one of the interview's. */
		questionId: InterviewQuestionId;
		/** When it was asked, in ms since the epoch. */
		startedAt: number;
	}): Promise<void> {
		const id = InterviewQuestionIdSchema.parse(questionId);
		await batch([
			db
				.updateTable("interviewQuestions")
				.set({ status: "in-progress", startedAt })
				.where("id", "=", id)
				.where("sectionId", "in", selectSectionIds(interviewId))
				.where("status", "=", "pending"),

			/** Read after the write above: only a question now in progress starts the interview. */
			db
				.updateTable("interviews")
				.set({
					startedAt,
					expiresAt: sql<number>`max(expires_at, ${startedAt + START_GRACE_MS})`,
				})
				.where("id", "=", asInterviewId(interviewId))
				.where("status", "=", "invited")
				.where("startedAt", "is", null)
				.where((eb) =>
					eb.exists(
						eb
							.selectFrom("interviewQuestions")
							.select("id")
							.where("id", "=", id)
							.where("sectionId", "in", selectSectionIds(interviewId))
							.where("status", "=", "in-progress"),
					),
				),
		]);
	}

	/**
	 * Keeps one instance of the interview's room as the agent reports it, which one write does at its
	 * start, at each heartbeat and at its close, so a first write that failed is made up for by the
	 * next. openedAt stays the first's, and a closed session stays as it closed:
	 *
	 *   new sid                     → written
	 *   known sid, still open       → seenAt and closeReason replaced
	 *   known sid, already closed   → unchanged, so a late heartbeat cannot reopen it
	 */
	async saveSession(session: InterviewSession): Promise<void> {
		await db
			.insertInto("interviewSessions")
			.values(InterviewSessionSchema.parse(session))
			.onConflict((conflict) =>
				conflict
					.column("roomSid")
					.doUpdateSet((eb) => ({
						seenAt: eb.ref("excluded.seenAt"),
						closeReason: eb.ref("excluded.closeReason"),
					}))
					.where("interviewSessions.closeReason", "is", null),
			)
			.execute();
	}

	/** The interview's sessions, the first first; none before its first call. */
	async readSessions(interviewId: InterviewId): Promise<InterviewSession[]> {
		const rows = await db
			.selectFrom("interviewSessions")
			.selectAll()
			.where("interviewId", "=", asInterviewId(interviewId))
			.orderBy("openedAt")
			.execute();
		return rows.map((row) => InterviewSessionSchema.parse(row));
	}

	/**
	 * The agent moves on from the question, as `status` says: done once it was asked, or skipped,
	 * asked or not (FINISHED_FROM), with what it heard: its recap, and each listen-for point the
	 * answer did or did not show. A question of another interview, or one already finished, stays
	 * as it is:
	 *
	 *   in-progress, done     → done, endedAt, recap and heard set
	 *   pending, skipped      → skipped, endedAt set, startedAt still null
	 *   pending, done         → pending (never asked)
	 *   done, skipped         → done
	 */
	async finishQuestion({
		interviewId,
		questionId,
		status,
		endedAt,
		recap,
		heard,
	}: {
		/** The interview. */
		interviewId: InterviewId;
		/** The question, one of the interview's. */
		questionId: InterviewQuestionId;
		/** Done or skipped. */
		status: FinishedStatus;
		/** When, in ms since the epoch. */
		endedAt: number;
		/** The agent's recap of the answer, or why it skipped it. */
		recap: string;
		/** Each listen-for point, and whether the answer showed it. */
		heard: HeardPoint[];
	}): Promise<void> {
		await db
			.updateTable("interviewQuestions")
			.set({ status, endedAt, recap, heard: HeardColumn.encode(heard) })
			.where("id", "=", InterviewQuestionIdSchema.parse(questionId))
			.where("sectionId", "in", selectSectionIds(interviewId))
			.where("status", "in", FINISHED_FROM[status])
			.execute();
	}

	/**
	 * Keeps a note the agent took, about one of the interview's questions or the interview as a
	 * whole. A question of another interview fails, keeping nothing.
	 */
	async addNote(note: InterviewNote): Promise<void> {
		const row = InterviewNoteSchema.parse(note);
		const holds =
			row.questionId === null || (await this.holdsQuestion(row.interviewId, row.questionId));
		if (!holds) throw new Error("The question is not one of the interview's");
		await db.insertInto("interviewNotes").values(row).execute();
	}

	/** The notes taken during the interview, the first first. */
	async readNotes(interviewId: InterviewId): Promise<InterviewNote[]> {
		const rows = await db
			.selectFrom("interviewNotes")
			.selectAll()
			.where("interviewId", "=", asInterviewId(interviewId))
			.orderBy("createdAt")
			.execute();
		return rows.map((row) => InterviewNoteSchema.parse(row));
	}

	/**
	 * Saves what evaluating the interview found, replacing an earlier evaluation: evaluating again, as a
	 * retry or a new version does, overwrites, never duplicates.
	 */
	async saveEvaluation(evaluation: InterviewEvaluation): Promise<void> {
		const row = EvaluationRowSchema.encode(evaluation);
		await db
			.insertInto("interviewEvaluations")
			.values(row)
			.onConflict((conflict) =>
				conflict.column("interviewId").doUpdateSet({
					version: row.version,
					report: row.report,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/** What evaluating the interview found; null before it ran. */
	async readEvaluation(interviewId: InterviewId): Promise<InterviewEvaluation | null> {
		const row = await db
			.selectFrom("interviewEvaluations")
			.selectAll()
			.where("interviewId", "=", asInterviewId(interviewId))
			.executeTakeFirst();
		if (row === undefined) return null;
		return EvaluationRowSchema.decode(row);
	}

	/** What evaluating the application's screening interview found; null before it was evaluated. */
	async screeningReport(applicationId: ApplicationId): Promise<ScreeningReport | null> {
		const row = await db
			.selectFrom("interviewEvaluations")
			.innerJoin("interviews", "interviews.id", "interviewEvaluations.interviewId")
			.select("interviewEvaluations.report")
			.where("interviews.applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("interviews.kind", "=", "screening")
			.executeTakeFirst();
		if (row === undefined) return null;
		return ScreeningReportSchema.parse(JSON.parse(row.report));
	}

	/** What evaluating the application's technical interview found; null before it was evaluated. */
	async technicalReport(applicationId: ApplicationId): Promise<TechnicalReport | null> {
		const row = await db
			.selectFrom("interviewEvaluations")
			.innerJoin("interviews", "interviews.id", "interviewEvaluations.interviewId")
			.select("interviewEvaluations.report")
			.where("interviews.applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("interviews.kind", "=", "technical")
			.executeTakeFirst();
		if (row === undefined) return null;
		return TechnicalReportSchema.parse(JSON.parse(row.report));
	}

	/**
	 * Saves the interview's code in its language, unless that language's code already saved is
	 * newer. The caller checks the interview is open and stamps the time when it saves.
	 */
	async saveCode(saved: InterviewCode): Promise<void> {
		await upsertCode(InterviewCodeSchema.parse(saved)).execute();
	}

	/** The code in the language open, the one saved last; null before the candidate typed any. */
	async readCode(interviewId: InterviewId): Promise<InterviewCode | null> {
		const codes = await this.readCodes(interviewId);
		return codes.at(0) ?? null;
	}

	/**
	 * Saves a solution the interviewer judged, replacing the one saved before for its approach, so
	 * each approach holds the latest:
	 *   naive saved at 10, then naive at 20 → the one of 20;  then optimized → both
	 */
	async saveSolution(solution: InterviewSolution): Promise<void> {
		const row = InterviewSolutionSchema.parse(solution);
		await db
			.insertInto("interviewSolutions")
			.values(row)
			.onConflict((conflict) =>
				conflict.columns(["interviewId", "approach"]).doUpdateSet((eb) => ({
					language: eb.ref("excluded.language"),
					code: eb.ref("excluded.code"),
					time: eb.ref("excluded.time"),
					space: eb.ref("excluded.space"),
					status: eb.ref("excluded.status"),
					notes: eb.ref("excluded.notes"),
					savedAt: eb.ref("excluded.savedAt"),
				})),
			)
			.execute();
	}

	/** The interview's solutions, in the order they were asked for: naive, then optimized. */
	async readSolutions(interviewId: InterviewId): Promise<InterviewSolution[]> {
		const rows = await db
			.selectFrom("interviewSolutions")
			.selectAll()
			.where("interviewId", "=", asInterviewId(interviewId))
			.execute();
		return rows
			.map((row) => InterviewSolutionSchema.parse(row))
			.sort(
				(a, b) => SOLUTION_APPROACHES.indexOf(a.approach) - SOLUTION_APPROACHES.indexOf(b.approach),
			);
	}

	/** The interview's code in each language, the one saved last first. */
	async readCodes(interviewId: InterviewId): Promise<InterviewCode[]> {
		const rows = await db
			.selectFrom("interviewCode")
			.selectAll()
			.where("interviewId", "=", asInterviewId(interviewId))
			.orderBy("savedAt", "desc")
			.execute();
		return rows.map((row) => InterviewCodeSchema.parse(row));
	}

	/** Whether the question is one of the interview's. */
	private async holdsQuestion(
		interviewId: InterviewId,
		questionId: InterviewQuestionId,
	): Promise<boolean> {
		const row = await db
			.selectFrom("interviewQuestions")
			.select("id")
			.where("id", "=", questionId)
			.where("sectionId", "in", selectSectionIds(interviewId))
			.executeTakeFirst();
		return row !== undefined;
	}
}

/** An evaluation as its row keeps it: its report as JSON. */
const EvaluationRowSchema = InterviewEvaluationSchema.extend({
	report: jsonColumn(InterviewReportSchema),
});

/** A list of strings, as followUps and listenFor keep theirs. */
const StringListColumn = jsonColumn(z.array(z.string()));

/** Each listen-for point, and whether the answer showed it, as heard keeps them. */
const HeardColumn = jsonColumn(z.array(HeardPointSchema));

/** The lines a question shows, as code keeps them. */
const CodeColumn = jsonColumn(QuestionCodeSchema);

/**
 * A question as its row keeps it: its follow-ups, what to listen for, what was heard and the lines it
 * shows as JSON.
 */
const QuestionRowSchema = InterviewQuestionFieldsSchema.extend({
	followUps: StringListColumn,
	listenFor: StringListColumn,
	code: CodeColumn.nullable(),
	heard: HeardColumn.nullable(),
});

/** Saves the interview's code, as Interviews.saveCode says. */
function upsertCode(row: InterviewCode) {
	return db
		.insertInto("interviewCode")
		.values(row)
		.onConflict((conflict) =>
			conflict
				.columns(["interviewId", "language"])
				.doUpdateSet((eb) => ({
					code: eb.ref("excluded.code"),
					savedAt: eb.ref("excluded.savedAt"),
				}))
				.whereRef("excluded.savedAt", ">=", "interviewCode.savedAt"),
		);
}

/** The ids of the interview's sections, as a subquery: what scopes a question to its interview. */
function selectSectionIds(interviewId: InterviewId) {
	return db
		.selectFrom("interviewSections")
		.select("id")
		.where("interviewId", "=", asInterviewId(interviewId));
}

/**
 * Inserts the sections, each left as it is when its id is there already, in as many statements
 * as D1's parameters take (chunked); no statement for none, as SQL inserts no empty list.
 */
function insertSections(rows: Tables["interviewSections"][]) {
	return chunked(rows, (chunk) =>
		db
			.insertInto("interviewSections")
			.values(chunk)
			.onConflict((conflict) => conflict.column("id").doNothing()),
	);
}

/**
 * Inserts the questions, as insertSections does the sections. A question binds its 15 columns,
 * so a plan of 7 or more takes more than one statement:
 *   12 questions → ⌊100 / 15⌋ = 6 a statement → 2 statements
 */
function insertQuestions(rows: Tables["interviewQuestions"][]) {
	return chunked(rows, (chunk) =>
		db
			.insertInto("interviewQuestions")
			.values(chunk)
			.onConflict((conflict) => conflict.column("id").doNothing()),
	);
}

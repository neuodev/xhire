import type { InterviewEndReason, InterviewKind } from "@xhire/common";
import { z } from "zod";

import { batch, db, type Tables } from "@/db";
import {
	type Interview,
	InterviewQuestionSchema,
	InterviewSchema,
	type InterviewSection,
	InterviewSectionSchema,
	type NewInterview,
} from "@/schemas/interviews";

/**
 * The interviews candidates are invited to, and their plans as the call follows them. The
 * engine invites, ends and expires them, each a step of the application workflow that Temporal
 * may retry, so each is safe to run again.
 */
export class Interviews {
	/**
	 * Invites the candidate: the interview, `invited`, and its sections and their questions,
	 * pending, in one atomic batch. Inviting again with the same ids, as a retry does, changes
	 * nothing; a second interview of the same kind for the application fails, writing nothing.
	 */
	async invite({ sections, ...interview }: NewInterview): Promise<void> {
		const row = InterviewSchema.parse({
			...interview,
			status: "invited",
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
		const sectionRows = sections.map(({ id, name, position }) => ({
			id,
			interviewId: row.id,
			name,
			position,
		}));
		const questionRows = sections.flatMap(({ id: sectionId, questions }) =>
			questions.map((question) =>
				InterviewQuestionSchema.parse({
					...question,
					sectionId,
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
	 * ends, so ending it again, or ending an expired one, changes nothing.
	 */
	async end({
		id,
		reason,
		endedAt,
	}: {
		id: string;
		reason: InterviewEndReason;
		endedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "completed", endReason: reason, endedAt })
			.where("id", "=", z.uuid().parse(id))
			.where("status", "=", "invited")
			.execute();
	}

	/**
	 * The interview's time to join ran out before it ended: `expired`. Only an invited interview
	 * expires, so a completed one stays as it is.
	 */
	async expire({ id, endedAt }: { id: string; endedAt: number }): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "expired", endedAt })
			.where("id", "=", z.uuid().parse(id))
			.where("status", "=", "invited")
			.execute();
	}

	/**
	 * The candidate joined the call: the moment it first started, kept from their first join, as
	 * they may join again after a dropped call. Only an invited interview starts.
	 */
	async start({ id, startedAt }: { id: string; startedAt: number }): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ startedAt })
			.where("id", "=", z.uuid().parse(id))
			.where("status", "=", "invited")
			.where("startedAt", "is", null)
			.execute();
	}

	/** The application's interview of this kind; null before the candidate is invited to one. */
	async ofApplication({
		applicationId,
		kind,
	}: {
		applicationId: string;
		kind: InterviewKind;
	}): Promise<Interview | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll()
			.where("applicationId", "=", z.uuid().parse(applicationId))
			.where("kind", "=", kind)
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewSchema.parse(row);
	}

	/** The interview; null when there is none with this id. */
	async get(id: string): Promise<Interview | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll()
			.where("id", "=", z.uuid().parse(id))
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewSchema.parse(row);
	}

	/** The interview's sections in order, each with its questions in order; none for no plan. */
	async sections(interviewId: string): Promise<InterviewSection[]> {
		const id = z.uuid().parse(interviewId);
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
				questions: questions.filter(({ sectionId }) => sectionId === section.id),
			}),
		);
	}
}

/**
 * Inserts the sections, each left as it is when its id is there already; no statement for
 * none, as SQL inserts no empty list.
 */
function insertSections(rows: Tables["interviewSections"][]) {
	if (rows.length === 0) return [];
	return [
		db
			.insertInto("interviewSections")
			.values(rows)
			.onConflict((conflict) => conflict.column("id").doNothing()),
	];
}

/** Inserts the questions, as insertSections does the sections. */
function insertQuestions(rows: Tables["interviewQuestions"][]) {
	if (rows.length === 0) return [];
	return [
		db
			.insertInto("interviewQuestions")
			.values(rows)
			.onConflict((conflict) => conflict.column("id").doNothing()),
	];
}

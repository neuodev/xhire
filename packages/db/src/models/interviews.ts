import type { InterviewEndReason, InterviewKind, QuestionStatus } from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { batch, db, rowid, type Tables } from "@/db";
import {
	type FinishedStatus,
	type HeardPoint,
	HeardPointSchema,
	type Interview,
	type InterviewCode,
	InterviewCodeSchema,
	type InterviewNote,
	InterviewNoteSchema,
	InterviewQuestionSchema,
	InterviewSchema,
	type InterviewSection,
	InterviewSectionSchema,
	type InterviewSnapshot,
	InterviewSnapshotSchema,
	type NewInterview,
} from "@/schemas/interviews";

/**
 * The interviews candidates are invited to, and their plans as the call follows them. The
 * engine invites, ends and expires them, each a step of the application workflow that Temporal
 * may retry, so each is safe to run again. The agent marks the questions and takes notes during
 * the call, and may mark one again after a dropped call. In the technical interview, the
 * candidate's page saves their code and its snapshots.
 */

/**
 * The statuses a question may be finished from: done only once it was asked (the table's
 * checks want a started_at for it), skipped whether it was asked or not.
 */
const FINISHED_FROM: Record<FinishedStatus, QuestionStatus[]> = {
	done: ["in-progress"],
	skipped: ["pending", "in-progress"],
};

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
				questions: questions
					.filter(({ sectionId }) => sectionId === section.id)
					.map((row) => QuestionRowSchema.decode(row)),
			}),
		);
	}

	/**
	 * The agent asks the question: in progress from `startedAt`. Only a pending question of this
	 * interview starts, so asking it again after a dropped call keeps the first moment, and a
	 * finished one stays finished.
	 */
	async startQuestion({
		interviewId,
		questionId,
		startedAt,
	}: {
		interviewId: string;
		questionId: string;
		startedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviewQuestions")
			.set({ status: "in-progress", startedAt })
			.where("id", "=", z.uuid().parse(questionId))
			.where("sectionId", "in", sectionsOf(interviewId))
			.where("status", "=", "pending")
			.execute();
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
		interviewId: string;
		questionId: string;
		status: FinishedStatus;
		endedAt: number;
		recap: string;
		heard: HeardPoint[];
	}): Promise<void> {
		await db
			.updateTable("interviewQuestions")
			.set({ status, endedAt, recap, heard: HeardColumn.encode(heard) })
			.where("id", "=", z.uuid().parse(questionId))
			.where("sectionId", "in", sectionsOf(interviewId))
			.where("status", "in", FINISHED_FROM[status])
			.execute();
	}

	/**
	 * Keeps a note the agent took, about one of the interview's questions or the interview as a
	 * whole. A question of another interview fails, keeping nothing.
	 */
	async addNote(note: InterviewNote): Promise<void> {
		const row = InterviewNoteSchema.parse(note);
		if (row.questionId !== null && !(await this.holdsQuestion(row.interviewId, row.questionId)))
			throw new Error("The question is not one of the interview's");
		await db.insertInto("interviewNotes").values(row).execute();
	}

	/** The notes taken during the interview, the first first. */
	async notes(interviewId: string): Promise<InterviewNote[]> {
		const rows = await db
			.selectFrom("interviewNotes")
			.selectAll()
			.where("interviewId", "=", z.uuid().parse(interviewId))
			.orderBy("createdAt")
			.execute();
		return rows.map((row) => InterviewNoteSchema.parse(row));
	}

	/**
	 * Saves the interview's code in its language, unless that language's code already saved is
	 * newer. The caller checks the interview is open and stamps the time when it saves.
	 */
	async saveCode(saved: InterviewCode): Promise<void> {
		await upsertCode(InterviewCodeSchema.parse(saved)).execute();
	}

	/** The code in the language open, the one saved last; null before the candidate typed any. */
	async code(interviewId: string): Promise<InterviewCode | null> {
		const codes = await this.codes(interviewId);
		return codes.at(0) ?? null;
	}

	/** The interview's code in each language, the one saved last first. */
	async codes(interviewId: string): Promise<InterviewCode[]> {
		const rows = await db
			.selectFrom("interviewCode")
			.selectAll()
			.where("interviewId", "=", z.uuid().parse(interviewId))
			.orderBy("savedAt", "desc")
			.execute();
		return rows.map((row) => InterviewCodeSchema.parse(row));
	}

	/**
	 * Keeps the code the candidate paused on as a snapshot, and saves it as the interview's code,
	 * in one batch. Code identical to the latest snapshot moves that one's time forward instead:
	 *
	 *   latest "a = 1" at 5 s, then "a = 1" at 40 s → one snapshot, at 40 s
	 *   latest "a = 1" at 5 s, then "a = 2" at 40 s → two snapshots
	 */
	async addSnapshot(snapshot: NewSnapshot): Promise<void> {
		const { interviewId, language, code, takenAt } = NewSnapshotSchema.parse(snapshot);
		/** The latest snapshot's id, when its code and language are these. */
		const same = db
			.selectFrom("interviewSnapshots")
			.select("id")
			.where("id", "=", latestSnapshot(interviewId))
			.where("language", "=", language)
			.where("code", "=", code);
		await batch([
			/** A new snapshot, unless the latest has this code. */
			db
				.insertInto("interviewSnapshots")
				.columns(["id", "interviewId", "language", "code", "takenAt"])
				.expression(
					db
						.selectFrom("interviews")
						.select((eb) => [
							eb.val(crypto.randomUUID()).as("id"),
							"interviews.id as interviewId",
							eb.val(language).as("language"),
							eb.val(code).as("code"),
							eb.val(takenAt).as("takenAt"),
						])
						.where("interviews.id", "=", interviewId)
						.where((eb) => eb.not(eb.exists(same))),
				),
			/** Else the latest moved forward to now. */
			db
				.updateTable("interviewSnapshots")
				.set({ takenAt })
				.where("id", "in", same)
				.where("takenAt", "<", takenAt),
			/** The code saved as the snapshot's. */
			upsertCode({ interviewId, language, code, savedAt: takenAt }),
		]);
	}

	/** The interview's snapshots, the first first. */
	async snapshots(interviewId: string): Promise<InterviewSnapshot[]> {
		const rows = await db
			.selectFrom("interviewSnapshots")
			.selectAll()
			.where("interviewId", "=", z.uuid().parse(interviewId))
			.orderBy("takenAt")
			.orderBy(rowid)
			.execute();
		return rows.map((row) => InterviewSnapshotSchema.parse(row));
	}

	/** Whether the question is one of the interview's. */
	private async holdsQuestion(interviewId: string, questionId: string): Promise<boolean> {
		const row = await db
			.selectFrom("interviewQuestions")
			.select("id")
			.where("id", "=", questionId)
			.where("sectionId", "in", sectionsOf(interviewId))
			.executeTakeFirst();
		return row !== undefined;
	}
}

/** A list of strings, as followUps and listenFor keep theirs. */
const StringListColumn = jsonColumn(z.array(z.string()));

/** Each listen-for point, and whether the answer showed it, as heard keeps them. */
const HeardColumn = jsonColumn(z.array(HeardPointSchema));

/** A question as its row keeps it: its follow-ups, what to listen for and what was heard as JSON. */
const QuestionRowSchema = InterviewQuestionSchema.extend({
	followUps: StringListColumn,
	listenFor: StringListColumn,
	heard: HeardColumn.nullable(),
});

/** A snapshot to keep: its id is the model's to give. */
const NewSnapshotSchema = InterviewSnapshotSchema.omit({ id: true });

/** See NewSnapshotSchema. */
type NewSnapshot = z.infer<typeof NewSnapshotSchema>;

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

/** The id of the interview's latest snapshot, as a subquery. */
function latestSnapshot(interviewId: string) {
	return db
		.selectFrom("interviewSnapshots")
		.select("id")
		.where("interviewId", "=", interviewId)
		.orderBy("takenAt", "desc")
		.orderBy(rowid, "desc")
		.limit(1);
}

/** The ids of the interview's sections, as a subquery: what scopes a question to its interview. */
function sectionsOf(interviewId: string) {
	return db
		.selectFrom("interviewSections")
		.select("id")
		.where("interviewId", "=", z.uuid().parse(interviewId));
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

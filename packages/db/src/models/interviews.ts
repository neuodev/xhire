import {
	type ApplicationId,
	ApplicationIdSchema,
	type InterviewEndReason,
	type InterviewId,
	InterviewIdSchema,
	type InterviewKind,
	type InterviewQuestionId,
	InterviewQuestionIdSchema,
	newSnapshotId,
	type QuestionStatus,
} from "@xhire/common";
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
	QuestionCodeSchema,
} from "@/schemas/interviews";

/**
 * The interviews candidates are invited to, and their plans as the call follows them. The
 * engine invites, ends and expires them, each a step of the application workflow that Temporal
 * may retry, so each is safe to run again. The agent marks the questions and takes notes during
 * the call, may mark one again after a dropped call, and ends the interview before telling the
 * workflow, so the end outlives a terminated run. In the technical interview, the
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
		id: InterviewId;
		reason: InterviewEndReason;
		endedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "completed", endReason: reason, endedAt })
			.where("id", "=", InterviewIdSchema.parse(id))
			.where("status", "=", "invited")
			.execute();
	}

	/**
	 * The interview's time to join ran out before it ended: `expired`. Only an invited interview
	 * expires, so a completed one stays as it is.
	 */
	async expire({ id, endedAt }: { id: InterviewId; endedAt: number }): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ status: "expired", endedAt })
			.where("id", "=", InterviewIdSchema.parse(id))
			.where("status", "=", "invited")
			.execute();
	}

	/**
	 * The candidate joined the call: the moment it first started, kept from their first join, as
	 * they may join again after a dropped call. Only an invited interview starts.
	 */
	async start({ id, startedAt }: { id: InterviewId; startedAt: number }): Promise<void> {
		await db
			.updateTable("interviews")
			.set({ startedAt })
			.where("id", "=", InterviewIdSchema.parse(id))
			.where("status", "=", "invited")
			.where("startedAt", "is", null)
			.execute();
	}

	/** The application's interview of this kind; null before the candidate is invited to one. */
	async ofApplication({
		applicationId,
		kind,
	}: {
		applicationId: ApplicationId;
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

	/** The interview; null when there is none with this id. */
	async get(id: InterviewId): Promise<Interview | null> {
		const row = await db
			.selectFrom("interviews")
			.selectAll()
			.where("id", "=", InterviewIdSchema.parse(id))
			.executeTakeFirst();
		if (row === undefined) return null;
		return InterviewSchema.parse(row);
	}

	/** The interview's sections in order, each with its questions in order; none for no plan. */
	async sections(interviewId: InterviewId): Promise<InterviewSection[]> {
		const id = InterviewIdSchema.parse(interviewId);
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
		interviewId: InterviewId;
		questionId: InterviewQuestionId;
		startedAt: number;
	}): Promise<void> {
		await db
			.updateTable("interviewQuestions")
			.set({ status: "in-progress", startedAt })
			.where("id", "=", InterviewQuestionIdSchema.parse(questionId))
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
		interviewId: InterviewId;
		questionId: InterviewQuestionId;
		status: FinishedStatus;
		endedAt: number;
		recap: string;
		heard: HeardPoint[];
	}): Promise<void> {
		await db
			.updateTable("interviewQuestions")
			.set({ status, endedAt, recap, heard: HeardColumn.encode(heard) })
			.where("id", "=", InterviewQuestionIdSchema.parse(questionId))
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
	async notes(interviewId: InterviewId): Promise<InterviewNote[]> {
		const rows = await db
			.selectFrom("interviewNotes")
			.selectAll()
			.where("interviewId", "=", InterviewIdSchema.parse(interviewId))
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
	async code(interviewId: InterviewId): Promise<InterviewCode | null> {
		const codes = await this.codes(interviewId);
		return codes.at(0) ?? null;
	}

	/** The interview's code in each language, the one saved last first. */
	async codes(interviewId: InterviewId): Promise<InterviewCode[]> {
		const rows = await db
			.selectFrom("interviewCode")
			.selectAll()
			.where("interviewId", "=", InterviewIdSchema.parse(interviewId))
			.orderBy("savedAt", "desc")
			.execute();
		return rows.map((row) => InterviewCodeSchema.parse(row));
	}

	/**
	 * Keeps the code the candidate paused on as a snapshot, and saves it as the interview's code,
	 * in one batch.
	 */
	async addSnapshot(snapshot: NewSnapshot): Promise<void> {
		const parsed = NewSnapshotSchema.parse(snapshot);
		await batch([
			db.insertInto("interviewSnapshots").values({ ...parsed, id: newSnapshotId() }),
			upsertCode({
				interviewId: parsed.interviewId,
				language: parsed.language,
				code: parsed.code,
				savedAt: parsed.takenAt,
			}),
		]);
	}

	/** The interview's snapshots, the first first. */
	async snapshots(interviewId: InterviewId): Promise<InterviewSnapshot[]> {
		const rows = await db
			.selectFrom("interviewSnapshots")
			.selectAll()
			.where("interviewId", "=", InterviewIdSchema.parse(interviewId))
			.orderBy("takenAt")
			.orderBy(rowid)
			.execute();
		return rows.map((row) => InterviewSnapshotSchema.parse(row));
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
			.where("sectionId", "in", sectionsOf(interviewId))
			.executeTakeFirst();
		return row !== undefined;
	}
}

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
const QuestionRowSchema = InterviewQuestionSchema.extend({
	followUps: StringListColumn,
	listenFor: StringListColumn,
	code: CodeColumn.nullable(),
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

/** The ids of the interview's sections, as a subquery: what scopes a question to its interview. */
function sectionsOf(interviewId: InterviewId) {
	return db
		.selectFrom("interviewSections")
		.select("id")
		.where("interviewId", "=", InterviewIdSchema.parse(interviewId));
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

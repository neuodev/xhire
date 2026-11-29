import {
	INTERVIEW_KINDS,
	type InterviewKind,
	type JobId,
	JobIdSchema,
	STAGES,
} from "@xhire/common";
import { type AgentEvent, type JobSnapshot, JobSnapshotSchema } from "@xhire/db/schemas";
import { z } from "zod";

import type { Call, Item } from "@/components/agent/items";

/**
 * Reads a tool call for the page: the parts of its input and output the recruiter is shown,
 * never the JSON itself. Each schema reads one or two fields of a tool's input or output, as the
 * engine's tools (engine/src/agent/tools) write them; the rest of it is left unread, so these
 * schemas are loose on purpose. What does not read is shown without that part.
 */

/** Where a call stands: running, done, refused by the recruiter, or failed. */
export type CallState = "running" | "done" | "refused" | "failed";

/** Where the call stands, from the recruiter's decision on it and its result. */
export function stateOf(call: Call): CallState {
	if (call.decision === false) return "refused";
	if (call.result === null) return "running";
	if (call.result.failed) return "failed";
	return "done";
}

/** Every tool the page words; a call to another is worded as "unknown". */
export const TOOLS = [
	"get-guide",
	"list-jobs",
	"create-job",
	"get-job",
	"update-job",
	"set-location",
	"set-skills",
	"set-budget",
	"find-assessments",
	"choose-assessment",
	"edit-assessment",
	"find-questions",
	"choose-question",
	"edit-question",
	"publish-job",
	"close-job",
	"list-applicants",
	"get-applicant",
	"get-applicant-overview",
	"get-applicant-analysis",
	"get-applicant-interview",
	"get-applicant-assessment",
	"get-billing",
	"list-transactions",
] as const;

/** A tool the page words, or "unknown". */
export type Tool = (typeof TOOLS)[number] | "unknown";

/** The tool a call is to, as the page words it. */
export function toolOf(call: Call): Tool {
	const tool = TOOLS.find((known) => known === call.tool);
	if (tool === undefined) return "unknown";
	return tool;
}

/** The job a call is about: the one its input names, else the one it made (create-job). */
export function jobIdOf(call: Call): JobId | null {
	const input = z.looseObject({ jobId: JobIdSchema }).safeParse(call.input);
	if (input.success) return input.data.jobId;
	const job = jobOf(call);
	if (job === null) return null;
	return job.id;
}

/**
 * The job a call left: as the write saved it, or as publish-job opened it, from what the call
 * shows the page (display). A result kept before writes had a display holds the job in its
 * output instead.
 */
export function jobOf(call: Call): JobSnapshot | null {
	if (call.result === null || call.result.failed) return null;
	return jobIn(call.result);
}

/** The job a result holds: in its display, else (kept before there was one) in its output. */
function jobIn({ output, display }: { output: unknown; display?: unknown }): JobSnapshot | null {
	return heldJob(display) ?? heldJob(output);
}

/** The job a value holds, whole or as its `job`; null for none. */
function heldJob(value: unknown): JobSnapshot | null {
	const job = JobSnapshotSchema.safeParse(value);
	if (job.success) return job.data;
	const held = z.looseObject({ job: JobSnapshotSchema }).safeParse(value);
	if (held.success) return held.data.job;
	return null;
}

/**
 * A line of a diff, as @xhire/common's textDiff writes it: unchanged, removed or added, and for a
 * changed line paired with one of the other kind, its text in parts, the words that changed
 * marked. Diffs kept before there were parts have none.
 */
const DiffLineSchema = z.strictObject({
	kind: z.enum(["same", "removed", "added"]),
	text: z.string(),
	parts: z.array(z.strictObject({ text: z.string(), changed: z.boolean() })).optional(),
});

/** See DiffLineSchema. */
export type DiffLine = z.infer<typeof DiffLineSchema>;

/** The text fields an edit's changes name, as the engine's tools name them. */
export const TEXT_FIELDS = ["role", "description", "title", "instructions", "statement"] as const;

/** One of TEXT_FIELDS. */
export type TextField = (typeof TEXT_FIELDS)[number];

/** What changed in one text field: its hunks, each a run of changed lines and those around it. */
export type FieldChange = { field: TextField; hunks: DiffLine[][] };

/** What a write's display says changed in its text, by field; the rest of it left unread. */
const ChangesSchema = z.looseObject({
	changes: z.partialRecord(z.enum(TEXT_FIELDS), z.array(z.array(DiffLineSchema))),
});

/**
 * What a call changed in its text, field by field, in the order the tool lists its fields (the
 * title before the description, brief or statement); none for a call that changed no text.
 *   update-job { changes: { description: [[removed "Five years", added "Three years"]] } }
 *   → [{ field: "description", hunks: [[…]] }]
 */
export function changesOf(call: Call): FieldChange[] {
	if (call.result === null || call.result.failed) return [];
	const display = ChangesSchema.safeParse(call.result.display);
	if (!display.success) return [];
	const { changes } = display.data;
	return TEXT_FIELDS.flatMap((field) => {
		const hunks = changes[field];
		if (hunks === undefined || hunks.length === 0) return [];
		return [{ field, hunks }];
	});
}

/**
 * The jobs the events' tool calls changed, by id, for a page showing one of them to read it
 * again: every write shows the page the job as it left it.
 */
export function jobsIn(events: AgentEvent[]): Set<JobId> {
	return new Set(
		events.flatMap(({ block }) => {
			if (block.kind !== "tool-result" || block.failed) return [];
			const job = jobIn(block);
			if (job === null) return [];
			return [job.id];
		}),
	);
}

/**
 * The words that fill a call's sentence: how many it found (jobs, assessments, questions,
 * applicants), the place asked for, the applicant read, the interview read
 * (get-applicant-interview's screening or technical); null for what the call does not have.
 */
export function valuesOf(call: Call): {
	count: number | null;
	place: string | null;
	name: string | null;
	kind: InterviewKind | null;
} {
	const output = call.result?.output;
	const applicant = z.looseObject({ name: z.string() }).safeParse(output);
	const place = z.looseObject({ place: z.string() }).safeParse(call.input);
	const interview = z.looseObject({ kind: z.enum(INTERVIEW_KINDS) }).safeParse(call.input);
	return {
		count: countOf(output),
		place: place.success ? place.data.place : null,
		name: applicant.success ? applicant.data.name : null,
		kind: interview.success ? interview.data.kind : null,
	};
}

/**
 * A page of what a listing tool found: its list under the name of what it lists, beside the
 * next page's cursor. A result kept before tools paged is the list alone.
 *   { jobs: [a, b], next: "…" };  { questions: [a], next: null };  [a, b, c] (before)
 */
const ListedSchema = z.union([
	z.array(z.unknown()),
	z
		.looseObject({
			jobs: z.array(z.unknown()).optional(),
			assessments: z.array(z.unknown()).optional(),
			questions: z.array(z.unknown()).optional(),
			transactions: z.array(z.unknown()).optional(),
		})
		.transform(({ jobs, assessments, questions, transactions }) =>
			[jobs, assessments, questions, transactions].find((list) => list !== undefined),
		),
]);

/**
 * How many a call found: every applicant to a job (their total, across pages), else what its
 * page listed; null for a call that lists nothing.
 *   { total: 34, applicants: [20 of them] } → 34;  { jobs: [a, b], next } → 2
 */
function countOf(output: unknown): number | null {
	const applicants = z.looseObject({ total: z.number() }).safeParse(output);
	if (applicants.success) return applicants.data.total;
	const listed = ListedSchema.safeParse(output);
	if (!listed.success || listed.data === undefined) return null;
	return listed.data.length;
}

/** The fields an update-job call saved, as the job form names them: role, seniority… */
export const JOB_FIELDS = [
	"role",
	"description",
	"seniority",
	"employmentType",
	"workplace",
] as const;

/**
 * The fields an update-job call saved, in the form's order: those it sent whole, and those it
 * edited.
 *   { role: "Engineer", edits: [{ field: "description", … }] } → ["role", "description"]
 */
export function fieldsOf(call: Call): (typeof JOB_FIELDS)[number][] {
	const input = z
		.looseObject({ edits: z.array(z.looseObject({ field: z.string() })).optional() })
		.safeParse(call.input);
	if (!input.success) return [];
	const edited = new Set(input.data.edits?.map(({ field }) => field));
	return JOB_FIELDS.filter((field) => field in input.data || edited.has(field));
}

/** A stage's limit, as set-budget takes it: a number of candidates, or null for none. */
export type Cap = { stage: (typeof STAGES)[number]; cap: number | null };

/** The limits a set-budget call sets, in the stages' order: only the stages it changes. */
export function capsOf(call: Call): Cap[] {
	const input = z
		.looseObject(
			Object.fromEntries(STAGES.map((stage) => [stage, z.number().nullable().optional()])),
		)
		.safeParse(call.input);
	if (!input.success) return [];
	return STAGES.flatMap((stage) => {
		const cap = input.data[stage];
		if (cap === undefined) return [];
		return [{ stage, cap }];
	});
}

/** What a draft still lacked when publish-job was called, as the job form names it. */
export function missingOf(call: Call): string[] {
	const output = z
		.looseObject({ published: z.literal(false), missing: z.array(z.string()) })
		.safeParse(call.result?.output);
	if (!output.success) return [];
	return output.data.missing.map((field) => (field === "locationId" ? "location" : field));
}

/**
 * The title of every job the conversation knows, by id (null for an untitled draft): from what
 * its calls returned. Later wins: a call that renamed a job shows its new title from then on.
 */
export function titlesOf(items: Item[]): Map<JobId, string | null> {
	return new Map(items.flatMap(titled));
}

/** A job as list-jobs lists it: its id and title, the rest left unread. */
const ListedJobSchema = z.looseObject({ id: JobIdSchema, role: z.string().nullable() });

/**
 * The jobs list-jobs listed: its page's, or (kept before it paged) the list alone.
 *   { jobs: [a, b], next } → [a, b];  [a, b] → [a, b]
 */
const ListedJobsSchema = z.union([
	z.looseObject({ jobs: z.array(ListedJobSchema) }).transform(({ jobs }) => jobs),
	z.array(ListedJobSchema),
]);

/** The jobs an item names, with their titles: a call's job, or the jobs it listed. */
function titled(item: Item): [JobId, string | null][] {
	if (item.kind !== "tool") return [];
	const job = jobOf(item);
	if (job !== null) return [[job.id, job.role]];
	const listed = ListedJobsSchema.safeParse(item.result?.output);
	if (!listed.success) return [];
	return listed.data.map((listedJob): [JobId, string | null] => [listedJob.id, listedJob.role]);
}

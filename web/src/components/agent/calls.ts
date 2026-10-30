import { STAGES } from "@xhire/common";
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
	"publish-job",
	"close-job",
	"list-applicants",
	"get-applicant",
	"get-billing",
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
export function jobIdOf(call: Call): string | null {
	const input = z.looseObject({ jobId: z.string() }).safeParse(call.input);
	if (input.success) return input.data.jobId;
	const job = jobOf(call);
	if (job === null) return null;
	return job.id;
}

/** The job a call returned: as it is after the call, or as publish-job opened it. */
export function jobOf(call: Call): JobSnapshot | null {
	if (call.result === null || call.result.failed) return null;
	return jobIn(call.result.output);
}

/**
 * The job a tool's output holds, whole or as its `job` (publish-job's, or beside the job's
 * assessment); null for none.
 */
function jobIn(output: unknown): JobSnapshot | null {
	const job = JobSnapshotSchema.safeParse(output);
	if (job.success) return job.data;
	const held = z.looseObject({ job: JobSnapshotSchema }).safeParse(output);
	if (held.success) return held.data.job;
	return null;
}

/**
 * The jobs the events' tool calls changed or read, by id, for a page showing one of them to read
 * it again: most job tools return the job as it is after the call, and the edits (update-job,
 * edit-assessment) its id beside what changed.
 */
export function jobsIn(events: AgentEvent[]): Set<string> {
	return new Set(
		events.flatMap(({ block }) => {
			if (block.kind !== "tool-result" || block.failed) return [];
			const job = jobIn(block.output);
			if (job !== null) return [job.id];
			const edited = z.looseObject({ jobId: z.string() }).safeParse(block.output);
			if (edited.success) return [edited.data.jobId];
			return [];
		}),
	);
}

/**
 * The title an update-job call left its job with: the last line its changes to the title added;
 * null for a call that left the title alone.
 *   changes.role [[removed "Backend Engineer", added "Senior Backend Engineer"]]
 *   → "Senior Backend Engineer"
 */
function retitled(call: Call): string | null {
	const output = z
		.looseObject({
			changes: z.looseObject({
				role: z.array(z.array(z.looseObject({ kind: z.string(), text: z.string() }))),
			}),
		})
		.safeParse(call.result?.output);
	if (!output.success) return null;
	const added = output.data.changes.role.flat().filter((line) => line.kind === "added");
	const last = added.at(-1);
	if (last === undefined) return null;
	return last.text;
}

/**
 * The words that fill a call's sentence: how many it found (jobs, applicants), the place asked
 * for, the applicant read; null for what the call does not have.
 */
export function valuesOf(call: Call): {
	count: number | null;
	place: string | null;
	name: string | null;
} {
	const output = call.result?.output;
	const jobs = z.array(z.unknown()).safeParse(output);
	const applicants = z.looseObject({ total: z.number() }).safeParse(output);
	const applicant = z.looseObject({ name: z.string() }).safeParse(output);
	const place = z.looseObject({ place: z.string() }).safeParse(call.input);
	return {
		count: countOf(jobs.data, applicants.data),
		place: place.success ? place.data.place : null,
		name: applicant.success ? applicant.data.name : null,
	};
}

/** How many a call found: the jobs or assessments it listed, or every applicant to a job. */
function countOf(jobs: unknown[] | undefined, applicants: { total: number } | undefined) {
	if (jobs !== undefined) return jobs.length;
	if (applicants !== undefined) return applicants.total;
	return null;
}

/** The fields an update-job call saved, as the job form names them: role, seniority… */
export const JOB_FIELDS = [
	"role",
	"description",
	"seniority",
	"employmentType",
	"workplace",
] as const;

/** The fields an update-job call sent, in the form's order. */
export function fieldsOf(call: Call): (typeof JOB_FIELDS)[number][] {
	const input = z.looseObject({}).safeParse(call.input);
	if (!input.success) return [];
	return JOB_FIELDS.filter((field) => field in input.data);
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
 * The title of every job the conversation knows, by id (null for an untitled draft): from its
 * job cards, and what its calls returned. Later wins: a call that renamed a job shows its new
 * title from then on.
 */
export function titlesOf(items: Item[]): Map<string, string | null> {
	return new Map(items.flatMap(titled));
}

/**
 * The jobs an item names, with their titles: a job card's, a call's job, the title an update-job
 * call left it with, or the jobs it listed.
 */
function titled(item: Item): [string, string | null][] {
	if (item.kind === "job") return [[item.job.id, item.job.role]];
	if (item.kind !== "tool") return [];
	const job = jobOf(item);
	if (job !== null) return [[job.id, job.role]];
	const jobId = jobIdOf(item);
	const title = retitled(item);
	if (jobId !== null && title !== null) return [[jobId, title]];
	const listed = z
		.array(z.looseObject({ id: z.string(), role: z.string().nullable() }))
		.safeParse(item.result?.output);
	if (!listed.success) return [];
	return listed.data.map((listedJob): [string, string | null] => [listedJob.id, listedJob.role]);
}

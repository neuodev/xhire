"use server";

import { INTERVIEW_KINDS, safe } from "@xhire/common";
import { SCREENING_SOURCES } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { isDev } from "@/env";
import { bucket } from "@/server/bucket";
import { workflows } from "@/server/workflows";

/**
 * Development only: everything we hold on one application, for the applicant page's inspector
 * (components/dev/inspector.tsx), opened from the command palette. D1's rows as they are read,
 * and every file the engine kept in the bucket for it: each model request's text, schema and
 * whole request, attempt by attempt, failed ones too (engine/src/screening/prompts.ts), and each
 * interview's plan. And rewinding it, to run its workflow again from the start
 * (rewindApplication). A server action is an endpoint anyone can call, so each one refuses
 * outside `next dev`, and serves only an application to the recruiter's own organization's job.
 */

/** Why a rewound application's run was ended, as Temporal's history shows it. */
const REWIND_REASON = "Rewound in development: everything it did is deleted, to run again";

/** The most keys R2 deletes in one call. */
const R2_DELETE_LIMIT = 1000;

/** Which application: the job it is to, and its id. */
const TargetSchema = z.strictObject({ jobId: z.uuid(), applicationId: z.uuid() });

type Target = z.infer<typeof TargetSchema>;

/** A row, or rows, of D1 about the application, under the name the inspector lists it by. */
export type InspectedRecord = { id: string; value: unknown };

/**
 * What a file in a request's group is, from its name's ending:
 *   prompt   .txt           the text the model read
 *   schema   .schema.json   the schema it answered in (Clef's questions, Claude's JSON schema)
 *   request  .request.json  Claude's whole request, as sent
 *   answer   .json          what came of it (an interview's plan)
 *   other    anything else, listed with its size only
 */
export type FilePart = "prompt" | "schema" | "request" | "answer" | "other";

/** One file of a group: what it is, its key in the bucket, and its size in bytes. */
export type InspectedFile = { part: FilePart; key: string; size: number };

/**
 * The files of one request, or one answer, named by their path under the application's folder
 * without the ending, so a request's text and schema, and a plan's prompt and the plan, group
 * together:
 *   prompts/<application>/github/pick.txt, .schema.json             → github/pick
 *   prompts/<application>/interviews/<id>/plan.txt, .schema.json    → interviews/<id>/plan
 *   interviews/<application>/<id>/plan.json                          → interviews/<id>/plan
 *   prompts/<application>/interviews/<id>/plan-attempt-2.request.json → interviews/<id>/plan-attempt-2
 */
export type FileGroup = { name: string; files: InspectedFile[] };

export type Inspection = { records: InspectedRecord[]; groups: FileGroup[] };

/** A file's content: JSON parsed, text as it is, or for anything else only what it is. */
export type FileContent =
	| { kind: "json"; value: unknown }
	| { kind: "text"; text: string }
	| { kind: "binary"; size: number };

/** The endings a file's part is read from, the longest first, as `.json` ends the others too. */
const PARTS: [string, FilePart][] = [
	[".schema.json", "schema"],
	[".request.json", "request"],
	[".json", "answer"],
	[".txt", "prompt"],
];

/** The parts a group lists its files in. */
const PART_ORDER: FilePart[] = ["prompt", "schema", "request", "answer", "other"];

/** Everything D1 and the bucket hold on the application. */
export async function inspectApplication(target: Target): Promise<Inspection> {
	const { applicationId, applicant } = await allowed(target);
	const [records, groups] = await Promise.all([
		readRecords(applicationId, applicant),
		listGroups(applicationId),
	]);
	return { records, groups };
}

/**
 * Takes the application back to the moment the candidate applied, and runs its workflow again
 * from there, as if for the first time:
 *
 *   1. its open run is ended, so nothing writes while the rest is deleted;
 *   2. every row that run wrote is deleted from D1 (models.dev.rewindApplication);
 *   3. every file it kept in the bucket is deleted: the prompts and the interviews' plans;
 *   4. `applied` is sent again, which starts a fresh run: screening, then the invitation.
 *
 * The application, the candidate and their CV stay.
 */
export async function rewindApplication(target: Target): Promise<void> {
	const { applicationId } = await allowed(target);
	await workflows().application.terminate(applicationId, REWIND_REASON);
	await models.dev.rewindApplication(applicationId);
	await deleteFiles(applicationId);
	await workflows().application.signal(applicationId, { kind: "applied" });
}

/** Deletes every file in the application's folders, as many keys a call as R2 takes. */
async function deleteFiles(applicationId: string): Promise<void> {
	const found = await Promise.all(folders(applicationId).map((folder) => listAll(folder)));
	const keys = found.flat().map(({ key }) => key);
	const calls = Array.from({ length: Math.ceil(keys.length / R2_DELETE_LIMIT) }, (_, call) =>
		keys.slice(call * R2_DELETE_LIMIT, (call + 1) * R2_DELETE_LIMIT),
	);
	await Promise.all(calls.map((batch) => bucket().delete(batch)));
}

/** One of the application's files in the bucket; a key outside its folders is refused. */
export async function inspectFile(target: Target & { key: string }): Promise<FileContent> {
	const { applicationId } = await allowed(target);
	const key = z.string().parse(target.key);
	const inside = folders(applicationId).some((folder) => key.startsWith(folder));
	if (!inside || key.split("/").includes(".."))
		throw new Error(`Not the application's file: ${key}`);
	const file = await bucket().get(key);
	if (file === null) throw new Error(`No file at ${key}`);
	const part = partOf(key);
	if (part === "other") return { kind: "binary", size: file.size };
	const text = await file.text();
	if (part === "prompt") return { kind: "text", text };
	const json = safe(() => JSON.parse(text));
	if (json.errored()) return { kind: "text", text };
	const value: unknown = json.unwrap();
	return { kind: "json", value };
}

/**
 * The application, once it is checked: development only, and an application to a job of the
 * recruiter's organization; with the applicant as the applicant page reads them.
 */
async function allowed(target: Target): Promise<{ applicationId: string; applicant: unknown }> {
	if (!isDev()) throw new Error("Inspecting an application is for development only");
	const { orgId } = await requireRecruiter();
	const { jobId, applicationId } = TargetSchema.parse({
		jobId: target.jobId,
		applicationId: target.applicationId,
	});
	const applicant = await models.applications.viewForOrg({ orgId, jobId, id: applicationId });
	if (applicant === null) throw new Error("No such application to the organization's job");
	return { applicationId, applicant };
}

/** The folders the engine keeps the application's files in: prompts, and interviews' plans. */
function folders(applicationId: string): string[] {
	return [`prompts/${applicationId}/`, `interviews/${applicationId}/`];
}

/**
 * D1's rows on the application, in the order the work happens: the application, what screening
 * scraped (the LinkedIn, as HarvestAPI's actors returned it: each part's columns and its raw
 * object), its three screenings, each interview with its plan's sections and the agent's notes,
 * then what it cost (model usage) and what it was charged (transactions). A part not there yet
 * is left out.
 */
async function readRecords(applicationId: string, applicant: unknown): Promise<InspectedRecord[]> {
	const [application, linkedin, screenings, interviews, usage, transactions] = await Promise.all([
		models.applications.byId(applicationId),
		models.linkedin.ofApplication(applicationId),
		Promise.all(SCREENING_SOURCES.map((source) => models.screenings.get(applicationId, source))),
		Promise.all(INTERVIEW_KINDS.map((kind) => readInterview(applicationId, kind))),
		models.usage.ofApplication(applicationId),
		models.transactions.ofApplication(applicationId),
	]);
	const found = [
		...(linkedin === null ? [] : [{ id: "scraped/linkedin", value: linkedin }]),
		...screenings.flatMap((screening) =>
			screening === null ? [] : [{ id: `screening/${screening.source}`, value: screening }],
		),
		...interviews.flatMap((interview) =>
			interview === null ? [] : [{ id: `interview/${interview.kind}`, value: interview.value }],
		),
	];
	return [
		{ id: "application", value: application },
		{ id: "applicant", value: applicant },
		...found,
		{ id: "model-usage", value: usage },
		{ id: "transactions", value: transactions },
	];
}

/** An interview of the kind, with its sections and notes; null before it was invited to. */
async function readInterview(applicationId: string, kind: (typeof INTERVIEW_KINDS)[number]) {
	const interview = await models.interviews.ofApplication({ applicationId, kind });
	if (interview === null) return null;
	const [sections, notes] = await Promise.all([
		models.interviews.sections(interview.id),
		models.interviews.notes(interview.id),
	]);
	return { kind, value: { interview, sections, notes } };
}

/** Every file in the application's folders, grouped by request, in name order. */
async function listGroups(applicationId: string): Promise<FileGroup[]> {
	const [prompts, interviews] = await Promise.all(
		folders(applicationId).map((folder) => listAll(folder)),
	);
	const files = [
		...prompts.map((object) => ({ object, name: nameOf(object.key, `prompts/${applicationId}/`) })),
		// interviews/<application>/<id>/plan.json → interviews/<id>/plan, beside its prompt.
		...interviews.map((object) => ({
			object,
			name: `interviews/${nameOf(object.key, `interviews/${applicationId}/`)}`,
		})),
	];
	const byName = Map.groupBy(files, ({ name }) => name);
	return [...byName.entries()]
		.map(([name, members]) => ({
			name,
			files: members
				.map(({ object }) => ({ part: partOf(object.key), key: object.key, size: object.size }))
				.sort((a, b) => PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part)),
		}))
		.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** Every object under the prefix, page after page. */
async function listAll(prefix: string, cursor?: string): Promise<R2Object[]> {
	const page = await bucket().list({ prefix, cursor });
	if (!page.truncated) return page.objects;
	return [...page.objects, ...(await listAll(prefix, page.cursor))];
}

/** A file's group name: its key under the folder, without its part's ending. */
function nameOf(key: string, folder: string): string {
	const path = key.slice(folder.length);
	const ending = PARTS.find(([suffix]) => path.endsWith(suffix));
	if (ending === undefined) return path;
	const [suffix] = ending;
	return path.slice(0, -suffix.length);
}

/** A file's part, from its name's ending. */
function partOf(key: string): FilePart {
	const ending = PARTS.find(([suffix]) => key.endsWith(suffix));
	if (ending === undefined) return "other";
	const [, part] = ending;
	return part;
}

"use server";

import { INTERVIEW_KINDS, safe } from "@xhire/common";
import { SCREENING_SOURCES } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { bucket, deleteAll, listAll } from "@/server/bucket";
import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: everything we hold on one application, for the inspector on the recruiter's
 * applicant page and the candidate's application page (components/dev/inspector.tsx), opened from
 * the command palette. D1's rows as they are read,
 * and every file the engine kept in the bucket for it: each model request's text, schema and
 * whole request, attempt by attempt, failed ones too (engine/src/screening/prompts.ts), and each
 * interview's plan. And rewinding it, to run its workflow again from the start
 * (rewindToCandidateAnalysis), or from its screening interview (rewindToScreeningInterview). A
 * server action is an endpoint anyone can call, so each one refuses outside `next dev`, and
 * serves only an application to the recruiter's own organization's job, or the candidate's own
 * application (devApplication).
 */

/**
 * Why an application rewound to candidate analysis had its run ended, as Temporal's history
 * shows it.
 */
const REWIND_CANDIDATE_ANALYSIS_REASON =
	"Rewound to candidate analysis in development: everything it did is deleted, to run again";

/**
 * Why an application rewound to its screening interview had its run ended, as Temporal's history
 * shows it.
 */
const REWIND_SCREENING_INTERVIEW_REASON =
	"Rewound to the screening interview in development: everything after screening is deleted, to invite again";

/** A row, or rows, of D1 about the application, under the name the inspector lists it by. */
export type InspectedRecord = { id: string; value: unknown };

/**
 * What a file in a request's group is, from its name's ending:
 *   prompt   .txt           the text the model read
 *   schema   .schema.json   the schema it answered in (Clef's questions, Claude's JSON schema)
 *   request  .request.json  Claude's whole request, as sent
 *   answer   .json          what came of it (Clef's response, an interview's plan)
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
export async function inspectApplication(target: DevTarget): Promise<Inspection> {
	const checked = await devApplication(target);
	const [records, groups] = await Promise.all([
		readRecords(checked.applicationId, checked.applicant),
		listGroups(checked.applicationId),
	]);
	return { records, groups };
}

/**
 * Takes the application back to the moment the candidate applied, before candidate analysis,
 * and runs its workflow again from there, as if for the first time:
 *
 *   1. its open run is ended, so nothing writes while the rest is deleted;
 *   2. every row that run wrote is deleted from D1 (models.dev.rewindToCandidateAnalysis);
 *   3. every file it kept in the bucket is deleted: the prompts, the interviews' plans and the
 *      assessment's archive;
 *   4. a `reset` to candidate analysis is sent, which starts a fresh run there: screening, then
 *      the invitation.
 *
 * The application, the candidate and their CV stay.
 */
export async function rewindToCandidateAnalysis(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	await workflows().application.terminate(checked.applicationId, REWIND_CANDIDATE_ANALYSIS_REASON);
	await models.dev.rewindToCandidateAnalysis(checked.applicationId);
	await deleteAll(folders(checked.applicationId));
	await workflows().application.signal(checked.applicationId, {
		kind: "reset",
		to: "candidate-analysis",
	});
}

/**
 * Takes the application back to the moment it was screened, before its screening interview, and
 * runs its workflow again from there, inviting the candidate afresh, for a week from now:
 *
 *   1. one not screened yet is refused, before anything changes (models.dev.screened);
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. every row from the screening interview on is deleted from D1, the assessment's and the
 *      technical interview's too (models.dev.rewindToScreeningInterview);
 *   4. every file from the screening interview on is deleted from the bucket: the interviews'
 *      plans' prompts and plans, and the assessment's archive;
 *   5. a `reset` to the screening interview is sent, which starts a fresh run there: screened
 *      already, it invites at once.
 *
 * What screening wrote stays, and so do the application, the candidate and their CV.
 */
export async function rewindToScreeningInterview(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	if (!(await models.dev.screened(checked.applicationId)))
		throw new Error("Not screened yet: rewind the application to candidate analysis instead");
	await workflows().application.terminate(checked.applicationId, REWIND_SCREENING_INTERVIEW_REASON);
	await models.dev.rewindToScreeningInterview(checked.applicationId);
	await deleteAll(screenedFolders(checked.applicationId));
	await workflows().application.signal(checked.applicationId, {
		kind: "reset",
		to: "screening-interview",
	});
}

/** One of the application's files in the bucket; a key outside its folders is refused. */
export async function inspectFile(target: DevTarget & { key: string }): Promise<FileContent> {
	const checked = await devApplication(target);
	const key = z.string().parse(target.key);
	/** Only a key inside one of its folders, and with no way out of it. */
	const inside = folders(checked.applicationId).some((folder) => key.startsWith(folder));
	if (!inside || key.split("/").includes(".."))
		throw new Error(`Not the application's file: ${key}`);
	const file = await bucket().get(key);
	if (file === null) throw new Error(`No file at ${key}`);
	/** Read by its part: text as it is, JSON parsed, or text again when it does not parse. */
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
 * The folders the engine keeps the application's files in: prompts, interviews' plans, and the
 * assessment's archive.
 */
function folders(applicationId: string): string[] {
	return [
		`prompts/${applicationId}/`,
		`interviews/${applicationId}/`,
		`assessments/${applicationId}/`,
	];
}

/**
 * The application's folders written from the screening interview on: its interviews', screening
 * and technical alike, each under its own id (their plans' prompts, and their plans:
 * engine/src/interview/plan.ts, planKey), and the assessment's archive and evaluation.
 *   prompts/<application>/interviews/<id>/plan.txt
 *   interviews/<application>/<id>/plan.json
 *   assessments/<application>/
 *   prompts/<application>/assessment.txt
 */
function screenedFolders(applicationId: string): string[] {
	return [
		`prompts/${applicationId}/interviews/`,
		`interviews/${applicationId}/`,
		...assessmentFolders(applicationId),
	];
}

/**
 * The application's files written from the assessment on: the submitted repository's archive,
 * and Clef's evaluation of it, each attempt's prompt, schema and response
 * (engine/src/activities/assessment, promptKey).
 *   assessments/<application>/
 *   prompts/<application>/assessment.txt, assessment.schema.json, assessment.json, …
 */
function assessmentFolders(applicationId: string): string[] {
	return [`assessments/${applicationId}/`, `prompts/${applicationId}/assessment`];
}

/**
 * D1's rows on the application, in the order the work happens: the application, what screening
 * scraped (the LinkedIn, as HarvestAPI's actors returned it: each part's columns and its raw
 * object), its three screenings, each interview with its plan's sections and the agent's notes,
 * the assessment's submission and its evaluation, then what it cost (model usage) and what it was
 * charged (transactions). A part not there yet is left out.
 */
async function readRecords(applicationId: string, applicant: unknown): Promise<InspectedRecord[]> {
	const [
		application,
		linkedin,
		screenings,
		interviews,
		submission,
		evaluation,
		usage,
		transactions,
	] = await Promise.all([
		models.applications.byId(applicationId),
		models.linkedin.ofApplication(applicationId),
		Promise.all(SCREENING_SOURCES.map((source) => models.screenings.get(applicationId, source))),
		Promise.all(INTERVIEW_KINDS.map((kind) => readInterview(applicationId, kind))),
		models.assessments.submissions.get(applicationId),
		models.assessments.evaluations.get(applicationId),
		models.usage.ofApplication(applicationId),
		models.transactions.ofApplication(applicationId),
	]);
	/** The parts there so far, each under its id: a null one, or a screening not run, is left out. */
	const found = [
		...(linkedin === null ? [] : [{ id: "scraped/linkedin", value: linkedin }]),
		...screenings.flatMap((screening) =>
			screening === null ? [] : [{ id: `screening/${screening.source}`, value: screening }],
		),
		...interviews.flatMap((interview) =>
			interview === null ? [] : [{ id: `interview/${interview.kind}`, value: interview.value }],
		),
		...(submission === null ? [] : [{ id: "assessment/submission", value: submission }]),
		...(evaluation === null ? [] : [{ id: "assessment/evaluation", value: evaluation }]),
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
	const [prompts, interviews, assessments] = await Promise.all(
		folders(applicationId).map((folder) => listAll(folder)),
	);
	/** Each file, named by its path under its folder, the interviews' and archive's prefixed. */
	const files = [
		...prompts.map((object) => ({ object, name: nameOf(object.key, `prompts/${applicationId}/`) })),
		// interviews/<application>/<id>/plan.json → interviews/<id>/plan, beside its prompt.
		...interviews.map((object) => ({
			object,
			name: `interviews/${nameOf(object.key, `interviews/${applicationId}/`)}`,
		})),
		// assessments/<application>/repo.bundle → assessments/repo.bundle.
		...assessments.map((object) => ({
			object,
			name: `assessments/${nameOf(object.key, `assessments/${applicationId}/`)}`,
		})),
	];
	/** The files grouped by name, each group's files in PART_ORDER, the groups in name order. */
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

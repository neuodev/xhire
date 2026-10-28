"use server";

import { INTERVIEW_KINDS, safe } from "@xhire/common";
import { SCREENING_SOURCES } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { requireRecruiter } from "@/auth/recruiter";
import { isDev } from "@/env";
import { bucket, listAll } from "@/server/bucket";
import { workflows } from "@/server/workflows";

/**
 * Development only: everything we hold on one application, for the inspector on the recruiter's
 * applicant page and the candidate's application page (components/dev/inspector.tsx), opened from
 * the command palette. D1's rows as they are read,
 * and every file the engine kept in the bucket for it: each model request's text, schema and
 * whole request, attempt by attempt, failed ones too (engine/src/screening/prompts.ts), and each
 * interview's plan. And rewinding it, to run its workflow again from the start
 * (rewindToCandidateAnalysis), or from its screening interview (rewindToScreeningInterview), and
 * moving it on to the assessment (assignAssessment). A server action is an endpoint anyone can
 * call, so each one refuses outside `next dev`, and serves only an application to the
 * recruiter's own organization's job, or the candidate's own application.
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

/** The most keys R2 deletes in one call. */
const R2_DELETE_LIMIT = 1000;

/** An application as the recruiter's applicant page names it: the job it is to, and its id. */
const RecruiterTargetSchema = z.strictObject({
	side: z.literal("recruiter"),
	jobId: z.uuid(),
	applicationId: z.uuid(),
});

/** An application as the candidate's application page names it: its id, theirs alone. */
const CandidateTargetSchema = z.strictObject({
	side: z.literal("candidate"),
	applicationId: z.uuid(),
});

/**
 * Which application, and from whose page: the recruiter's (an application to their
 * organization's job) or the candidate's (their own application). Each side is checked as its
 * page is (allowed).
 */
const TargetSchema = z.discriminatedUnion("side", [RecruiterTargetSchema, CandidateTargetSchema]);

/** Which application to inspect, and from whose page (TargetSchema). */
export type InspectTarget = z.infer<typeof TargetSchema>;

/** Short for InspectTarget, as the actions below name it. */
type Target = InspectTarget;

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
	const checked = await allowed(target);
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
export async function rewindToCandidateAnalysis(target: Target): Promise<void> {
	const checked = await allowed(target);
	await workflows().application.terminate(checked.applicationId, REWIND_CANDIDATE_ANALYSIS_REASON);
	await models.dev.rewindToCandidateAnalysis(checked.applicationId);
	await deleteFiles(folders(checked.applicationId));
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
export async function rewindToScreeningInterview(target: Target): Promise<void> {
	const checked = await allowed(target);
	if (!(await models.dev.screened(checked.applicationId)))
		throw new Error("Not screened yet: rewind the application to candidate analysis instead");
	await workflows().application.terminate(checked.applicationId, REWIND_SCREENING_INTERVIEW_REASON);
	await models.dev.rewindToScreeningInterview(checked.applicationId);
	await deleteFiles(screenedFolders(checked.applicationId));
	await workflows().application.signal(checked.applicationId, {
		kind: "reset",
		to: "screening-interview",
	});
}

/**
 * Moves the candidate on to their job's assessment, as ranking will once it exists: the workflow
 * invites them once the screening interview is over, and ignores it before.
 */
export async function assignAssessment(target: Target): Promise<void> {
	const checked = await allowed(target);
	await workflows().application.signal(checked.applicationId, { kind: "assessment-assigned" });
}

/** Deletes every file in these folders, as many keys a call as R2 takes. */
async function deleteFiles(prefixes: readonly string[]): Promise<void> {
	const found = await Promise.all(prefixes.map((folder) => listAll(folder)));
	const keys = found.flat().map(({ key }) => key);
	const calls = Array.from({ length: Math.ceil(keys.length / R2_DELETE_LIMIT) }, (_, call) =>
		keys.slice(call * R2_DELETE_LIMIT, (call + 1) * R2_DELETE_LIMIT),
	);
	await Promise.all(calls.map((batch) => bucket().delete(batch)));
}

/** One of the application's files in the bucket; a key outside its folders is refused. */
export async function inspectFile(target: Target & { key: string }): Promise<FileContent> {
	const checked = await allowed(target);
	const key = z.string().parse(target.key);
	const inside = folders(checked.applicationId).some((folder) => key.startsWith(folder));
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

/** What an action reads of a checked application: its id, and the applicant as its page reads them. */
type Allowed = { applicationId: string; applicant: unknown };

/**
 * The application, once it is checked: development only, and from the recruiter's side an
 * application to a job of their organization, from the candidate's their own application; with
 * the applicant as that page reads them. The target is read alone (targetOf), without what an
 * action takes beside it.
 */
async function allowed(target: Target): Promise<Allowed> {
	if (!isDev()) throw new Error("Inspecting an application is for development only");
	const parsed = TargetSchema.parse(targetOf(target));
	if (parsed.side === "candidate") return candidateApplication(parsed.applicationId);
	return recruiterApplication(parsed);
}

/**
 * The target's own fields, for the strict schema: inspectFile's key, beside them, is left out.
 *   { side: "candidate", applicationId, key } → { side: "candidate", applicationId }
 */
function targetOf(target: Target): Target {
	if (target.side === "candidate")
		return { side: target.side, applicationId: target.applicationId };
	return { side: target.side, jobId: target.jobId, applicationId: target.applicationId };
}

/** An application to a job of the recruiter's organization, as their applicant page reads it. */
async function recruiterApplication({
	jobId,
	applicationId,
}: z.infer<typeof RecruiterTargetSchema>): Promise<Allowed> {
	const recruiter = await requireRecruiter();
	const applicant = await models.applications.viewForOrg({
		orgId: recruiter.orgId,
		jobId,
		id: applicationId,
	});
	if (applicant === null) throw new Error("No such application to the organization's job");
	return { applicationId, applicant };
}

/** The candidate's own application, as their application page reads it. */
async function candidateApplication(applicationId: string): Promise<Allowed> {
	const candidate = await requireCandidate();
	const applicant = await models.applications.view(candidate.userId, applicationId);
	if (applicant === null) throw new Error("No such application of the candidate's");
	return { applicationId, applicant };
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
 * engine/src/interview/plan.ts, planKey), and the assessment's archive.
 *   prompts/<application>/interviews/<id>/plan.txt
 *   interviews/<application>/<id>/plan.json
 *   assessments/<application>/
 */
function screenedFolders(applicationId: string): string[] {
	return [
		`prompts/${applicationId}/interviews/`,
		`interviews/${applicationId}/`,
		`assessments/${applicationId}/`,
	];
}

/**
 * D1's rows on the application, in the order the work happens: the application, what screening
 * scraped (the LinkedIn, as HarvestAPI's actors returned it: each part's columns and its raw
 * object), its three screenings, each interview with its plan's sections and the agent's notes,
 * the assessment's submission, then what it cost (model usage) and what it was charged
 * (transactions). A part not there yet is left out.
 */
async function readRecords(applicationId: string, applicant: unknown): Promise<InspectedRecord[]> {
	const [application, linkedin, screenings, interviews, submission, usage, transactions] =
		await Promise.all([
			models.applications.byId(applicationId),
			models.linkedin.ofApplication(applicationId),
			Promise.all(SCREENING_SOURCES.map((source) => models.screenings.get(applicationId, source))),
			Promise.all(INTERVIEW_KINDS.map((kind) => readInterview(applicationId, kind))),
			models.assessmentSubmissions.get(applicationId),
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
		...(submission === null ? [] : [{ id: "assessment/submission", value: submission }]),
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

"use server";

import {
	type ApplicationId,
	INTERVIEW_KINDS,
	type InterviewId,
	type InterviewKind,
	type Stage,
	safe,
	storage,
} from "@xhire/common";
import type { Summary } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { bucket, deleteAll, listAll } from "@/server/bucket";
import { type DevTarget, devApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

/**
 * Development only: everything we hold on one application, for the inspector on the recruiter's
 * applicant page and the candidate's pages of it (components/dev/inspector.tsx), opened from the
 * command palette. D1's rows as they are read, and every file kept in the bucket for it: each
 * model request's text, schema and whole request, attempt by attempt, failed ones too
 * (engine/src/shared/prompts.ts), each interview's plan, the assessment's archive, and each
 * call the agent held, with its last request to Claude, its transcript and its recordings
 * (agents/src/archive.ts), played from app/dev/files. And rewinding it, to run its workflow again
 * from the start (rewindToCandidateAnalysis), or from its screening interview
 * (rewindPreScreeningPlan). A server action is an endpoint anyone can call, so each one
 * refuses outside `next dev`, and serves only an application to the recruiter's own
 * organization's job, or the candidate's own application (devApplication).
 */

/**
 * Why an application rewound to candidate analysis had its run ended, as Temporal's history
 * shows it.
 */
const REWIND_CANDIDATE_ANALYSIS_REASON =
	"Rewound to candidate analysis in development: everything it did is deleted, to run again";

/**
 * Why an application rewound to before its screening interview's plan had its run ended, as
 * Temporal's history shows it.
 */
const REWIND_PRE_SCREENING_PLAN_REASON =
	"Rewound to before the screening interview's plan in development: everything after analysis is deleted, to plan and invite again";

/**
 * Why an application whose screening interview was reopened had its run ended, as Temporal's
 * history shows it.
 */
const REWIND_POST_SCREENING_INTERVIEW_INVITATION_REASON =
	"Reopened the screening interview in development: its plan kept, everything since the invitation is wiped, to join again";

/**
 * Why an application rewound to before its screening interview's evaluation had its run ended, as
 * Temporal's history shows it.
 */
const REWIND_PRE_SCREENING_EVALUATION_REASON =
	"Rewound to before the screening interview's evaluation in development: its call kept, its evaluation and everything after it deleted, to evaluate again";

/**
 * Where the inspector lists something: under the application itself (the application, the
 * applicant, what it cost and was charged), or under the stage it belongs to.
 */
export type Section = "application" | Stage;

/** A row, or rows, of D1 about the application, under the name and section it is listed by. */
export type InspectedRecord = { id: string; section: Section; value: unknown };

/**
 * What a file in a group is, from its name:
 *   prompt      .txt             the text the model read
 *   schema      .schema.json     the schema it answered in (Clef's questions, Claude's JSON schema)
 *   request     .request.json    Claude's whole request, as sent; a call's request-<room sid>.json,
 *                                its last
 *   answer      .json            what came of it (Clef's response, an interview's plan)
 *   transcript  transcript-<room sid>.json  a call's conversation, with its tool calls
 *   audio       .ogg             a call's voices, mixed
 *   video       .webm, .mp4      a call's camera
 *   other       anything else, listed with its size only
 */
export type FilePart =
	| "prompt"
	| "schema"
	| "request"
	| "answer"
	| "transcript"
	| "audio"
	| "video"
	| "other";

/**
 * One file of a group: what it is, its key in the bucket, its size in bytes, and when it was
 * written, in ms since the epoch.
 */
export type InspectedFile = { part: FilePart; key: string; size: number; uploaded: number };

/**
 * The files of one request, one answer, or one interview's calls, named by their path under the
 * application's folder without the ending, so a request's text and schema, a plan's prompt and
 * the plan, and an interview's call files group together, the calls under `calls/<kind>`, apart
 * from the interview's row (`interview/<kind>`); `updated` is when its newest file was written,
 * in ms since the epoch:
 *   prompts/<application>/github/pick.txt, .schema.json             → github/pick
 *   prompts/<application>/interviews/<id>/plan.txt, .schema.json    → interviews/<id>/plan
 *   interviews/<application>/<id>/plan.json                          → interviews/<id>/plan
 *   prompts/<application>/interviews/<id>/plan-attempt-2.request.json → interviews/<id>/plan-attempt-2
 *   applications/<application>/assessment/repo.bundle                → assessment/repo.bundle
 *   applications/<application>/interviews/screening/audio-….ogg      → calls/screening
 */
export type FileGroup = { name: string; section: Section; updated: number; files: InspectedFile[] };

export type Inspection = { records: InspectedRecord[]; groups: FileGroup[] };

/**
 * A file's content: JSON parsed, text as it is, a call's audio or camera as the address that
 * plays it (app/dev/files), or for anything else only what it is.
 */
export type FileContent =
	| { kind: "json"; value: unknown }
	| { kind: "text"; text: string }
	| { kind: "media"; url: string }
	| { kind: "binary"; size: number };

/** The endings a file's part is read from, the longest first, as `.json` ends the others too. */
const PARTS: [string, FilePart][] = [
	["/transcript.json", "transcript"],
	["/request.json", "request"],
	[".schema.json", "schema"],
	[".request.json", "request"],
	[".json", "answer"],
	[".txt", "prompt"],
	[".ogg", "audio"],
	[".webm", "video"],
	[".mp4", "video"],
];

/** The parts a group lists its files in: a call's transcript first. */
const PART_ORDER: FilePart[] = [
	"transcript",
	"prompt",
	"schema",
	"request",
	"answer",
	"audio",
	"video",
	"other",
];

/** The parts played rather than read. */
const MEDIA_PARTS = new Set<FilePart>(["audio", "video"]);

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
 *   3. every file kept in the bucket for it is deleted: the prompts, the interviews' plans, the
 *      assessment's archive and the calls;
 *   4. a `resume` is sent, which starts a fresh run, finding nothing done: analysis, then the
 *      invitation.
 *
 * The application, the candidate and their CV stay.
 */
export async function rewindToCandidateAnalysis(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	await workflows().application.terminate(checked.applicationId, REWIND_CANDIDATE_ANALYSIS_REASON);
	await models.dev.rewindToCandidateAnalysis(checked.applicationId);
	await deleteAll(folders(checked.applicationId));
	await workflows().application.signal(checked.applicationId, "resume", {});
}

/**
 * Takes the application back to the moment it was analyzed, before its screening interview's plan, and
 * runs its workflow again from there, inviting the candidate afresh, for a week from now:
 *
 *   1. one not analyzed yet is refused, before anything changes (models.dev.isAnalysisDone);
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. every row from the screening interview on is deleted from D1, the assessment's and the
 *      technical interview's too (models.dev.rewindPreScreeningPlan);
 *   4. every file from the screening interview on is deleted from the bucket: the interviews'
 *      plans' prompts and plans, their calls, and the assessment's archive;
 *   5. a `resume` is sent, which starts a fresh run, finding the candidate analyzed: it invites at
 *      once.
 *
 * What analysis wrote stays, and so do the application, the candidate and their CV.
 */
export async function rewindPreScreeningPlan(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	const analyzed = await models.dev.isAnalysisDone(checked.applicationId);
	if (!analyzed)
		throw new Error("Not analyzed yet: rewind the application to candidate analysis instead");
	await workflows().application.terminate(checked.applicationId, REWIND_PRE_SCREENING_PLAN_REASON);
	await models.dev.rewindPreScreeningPlan(checked.applicationId);
	await deleteAll(analyzedFolders(checked.applicationId));
	await workflows().application.signal(checked.applicationId, "resume", {});
}

/**
 * Takes the application back to the moment the candidate was invited to the screening interview,
 * its plan already written, and runs its workflow again from there, waiting for them to join,
 * with no plan asked of Claude again:
 *
 *   1. one with no screening interview is refused, before anything changes;
 *   2. its open run is ended, so nothing writes while the rest is wiped;
 *   3. D1 takes the interview back to just invited, for as long as it first was from now, its
 *      answers, notes, calls' cost, and the stages after it gone, its charge held again
 *      (models.dev.rewindPostScreeningInterviewInvitation);
 *   4. every file since the invitation is deleted from the bucket: both interviews' calls, the
 *      technical interview's plan, and the assessment's archive; the screening interview's plan
 *      and its prompt stay;
 *   5. a `resume` is sent, which starts a fresh run, finding the candidate invited: it waits for
 *      the call.
 *
 * What analysis wrote stays, and so do the application, the candidate and their CV.
 */
export async function rewindPostScreeningInterviewInvitation(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	const [screening, technical] = await Promise.all([
		models.interviews.readByKind({ applicationId: checked.applicationId, kind: "screening" }),
		models.interviews.readByKind({ applicationId: checked.applicationId, kind: "technical" }),
	]);
	if (screening === null)
		throw new Error(
			"No screening interview yet: rewind to before the screening interview's plan instead",
		);
	await workflows().application.terminate(
		checked.applicationId,
		REWIND_POST_SCREENING_INTERVIEW_INVITATION_REASON,
	);
	await models.dev.rewindPostScreeningInterviewInvitation({
		applicationId: checked.applicationId,
		now: Date.now(),
	});
	await deleteAll([
		storage.calls.root(checked.applicationId),
		...planFolders({ applicationId: checked.applicationId, interview: technical }),
		...assessmentFolders(checked.applicationId),
	]);
	await workflows().application.signal(checked.applicationId, "resume", {});
}

/**
 * Takes the application back to the moment its screening interview ended, before it was
 * evaluated, and runs its workflow again from there, so it evaluates the same call again, as a
 * change to the evaluation is tried:
 *
 *   1. one whose screening interview has not ended is refused, before anything changes;
 *   2. its open run is ended, so nothing writes while the rest is deleted;
 *   3. its evaluation, and every stage after it, are deleted from D1, its charge held again
 *      (models.dev.rewindPreScreeningEvaluation);
 *   4. the files after it are deleted from the bucket: the evaluation's prompt, the technical
 *      interview's calls and plan, and the assessment's archive; the screening interview's calls,
 *      transcript included, and its plan stay;
 *   5. a `resume` is sent, which starts a fresh run, finding the interview ended and its charge
 *      held: it evaluates it again.
 *
 * What analysis wrote stays, and so do the application, the candidate and their CV.
 */
export async function rewindPreScreeningEvaluation(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	const applicationId = checked.applicationId;
	const [screening, technical] = await Promise.all([
		models.interviews.readByKind({ applicationId, kind: "screening" }),
		models.interviews.readByKind({ applicationId, kind: "technical" }),
	]);
	if (screening?.status !== "completed")
		throw new Error(
			"The screening interview has not ended yet: there is nothing to evaluate again",
		);
	await workflows().application.terminate(applicationId, REWIND_PRE_SCREENING_EVALUATION_REASON);
	await models.dev.rewindPreScreeningEvaluation(applicationId);
	await deleteAll([
		`${storage.prompts.interview(applicationId, screening.id)}evaluation`,
		storage.calls.folder(applicationId, "technical"),
		...planFolders({ applicationId, interview: technical }),
		...assessmentFolders(applicationId),
	]);
	await workflows().application.signal(applicationId, "resume", {});
}

/**
 * The folders of an interview's plan: the prompt it was written from, and the plan itself
 * (engine/src/interview/screening/plan.ts, planKey); none for no interview.
 *   prompts/<application>/interviews/<id>/,  interviews/<application>/<id>/
 */
function planFolders({
	applicationId,
	interview,
}: {
	applicationId: ApplicationId;
	interview: { id: InterviewId } | null;
}): string[] {
	if (interview === null) return [];
	return [
		storage.prompts.interview(applicationId, interview.id),
		storage.plans.folder(applicationId, interview.id),
	];
}

/** One of the application's files in the bucket; a key outside its folders is refused. */
export async function inspectFile(target: DevTarget & { key: string }): Promise<FileContent> {
	const checked = await devApplication(target);
	const key = z.string().parse(target.key);
	/** Only a key inside one of its folders, and with no way out of it. */
	const inside = folders(checked.applicationId).some((folder) => key.startsWith(folder));
	if (!inside || key.split("/").includes(".."))
		throw new Error(`Not the application's file: ${key}`);
	/** A call's audio or camera is played from its address, not read here. */
	const part = partOf(key);
	if (MEDIA_PARTS.has(part)) return { kind: "media", url: fileUrl(key) };
	const file = await bucket().get(key);
	if (file === null) throw new Error(`No file at ${key}`);
	/** Read by its part: text as it is, JSON parsed, or text again when it does not parse. */
	if (part === "other") return { kind: "binary", size: file.size };
	const text = await file.text();
	if (part === "prompt") return { kind: "text", text };
	const json = safe(() => JSON.parse(text));
	if (json.errored()) return { kind: "text", text };
	const value: unknown = json.unwrap();
	return { kind: "json", value };
}

/**
 * The folders the application's files are kept in: the engine's prompts and interviews' plans,
 * and the application's own folder, which holds the assessment's archive and the agent's calls,
 * each with its request, transcript and recordings (agents/src/archive.ts). listGroups reads
 * them in this order.
 */
function folders(applicationId: ApplicationId): string[] {
	return [
		storage.prompts.folder(applicationId),
		storage.plans.root(applicationId),
		storage.applications.folder(applicationId),
	];
}

/**
 * The application's folders written from the screening interview on: its interviews', screening
 * and technical alike, each under its own id (their plans' prompts, and their plans:
 * engine/src/interview/screening/plan.ts, planKey), their calls, each interview's in its kind's folder, and
 * the assessment's archive and evaluation.
 *   prompts/<application>/interviews/<id>/plan.txt
 *   interviews/<application>/<id>/plan.json
 *   applications/<application>/interviews/screening/transcript-<room sid>.json
 *   applications/<application>/assessment/
 *   prompts/<application>/assessment.txt
 */
function analyzedFolders(applicationId: ApplicationId): string[] {
	return [
		storage.prompts.interviews(applicationId),
		storage.plans.root(applicationId),
		storage.calls.root(applicationId),
		...assessmentFolders(applicationId),
	];
}

/**
 * The application's files written from the assessment on: the submitted repository's archive,
 * and Clef's evaluation of it, each attempt's prompt, schema and response
 * (engine/src/activities/assessment).
 *   applications/<application>/assessment/
 *   prompts/<application>/assessment.txt, assessment.schema.json, assessment.json, …
 */
function assessmentFolders(applicationId: ApplicationId): string[] {
	return [storage.assessment.folder(applicationId), storage.prompts.assessment(applicationId)];
}

/**
 * Where the browser plays a call's audio or camera from, in development (app/dev/files):
 *   applications/0b6f…/interviews/screening/audio-2026….ogg
 *   → /dev/files/applications/0b6f…/interviews/screening/audio-2026….ogg
 */
function fileUrl(key: string): string {
	return `/dev/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/**
 * D1's rows on the application, in the order the work happens: the application, what analysis
 * scraped (the LinkedIn, as HarvestAPI's actors returned it: each part's columns and its raw
 * object), its three reports, each interview with its plan's sections and the agent's notes,
 * the assessment's submission and its evaluation, each stage's summaries, then what it cost (model
 * usage) and what it was charged (transactions). A part not there yet is left out.
 */
async function readRecords(
	applicationId: ApplicationId,
	applicant: unknown,
): Promise<InspectedRecord[]> {
	const [
		application,
		linkedin,
		analyses,
		interviews,
		submission,
		evaluation,
		summaries,
		usage,
		transactions,
	] = await Promise.all([
		models.applications.byId(applicationId),
		models.linkedin.ofApplication(applicationId),
		models.analyses.ofApplication(applicationId),
		Promise.all(INTERVIEW_KINDS.map((kind) => readInterview(applicationId, kind))),
		models.assessments.submissions.get(applicationId),
		models.assessments.evaluations.get(applicationId),
		models.summaries.ofApplication(applicationId),
		models.usage.ofApplication(applicationId),
		models.transactions.ofApplication(applicationId),
	]);
	/**
	 * What candidate analysis read and wrote, each interview the candidate was invited to, the
	 * assessment they submitted, and each summary, each under its stage; a part not there yet is
	 * left out.
	 */
	const found: InspectedRecord[] = [
		...[linkedin]
			.filter((scraped) => scraped !== null)
			.map((scraped) => ({ id: "scraped/linkedin", section: ANALYSIS, value: scraped })),
		...analyses.map((analysis) => ({
			id: `analysis/${analysis.source}`,
			section: ANALYSIS,
			value: analysis,
		})),
		...interviews
			.filter((interview) => interview !== null)
			.map((interview) => ({
				id: `interview/${interview.kind}`,
				section: interview.kind,
				value: interview.value,
			})),
		...[submission]
			.filter((submitted) => submitted !== null)
			.map((submitted) => ({ id: "assessment/submission", section: ASSESSMENT, value: submitted })),
		...[evaluation]
			.filter((evaluated) => evaluated !== null)
			.map((evaluated) => ({ id: "assessment/evaluation", section: ASSESSMENT, value: evaluated })),
		...summaries.map((summary) => ({
			id: `summary/${summary.subject}`,
			section: SUMMARY_SECTIONS[summary.subject],
			value: summary,
		})),
	];
	return [
		{ id: "application", section: "application", value: application },
		{ id: "applicant", section: "application", value: applicant },
		...found,
		{ id: "model-usage", section: "application", value: usage },
		{ id: "transactions", section: "application", value: transactions },
	];
}

/** The stage what analysis scraped and judged belongs to. */
const ANALYSIS: Section = "analysis";

/** The stage the assessment's submission, evaluation and files belong to. */
const ASSESSMENT: Section = "assessment";

/** The stage each summary belongs to: a source's to analysis, an interview's to its own. */
const SUMMARY_SECTIONS: Record<Summary["subject"], Section> = {
	cv: ANALYSIS,
	linkedin: ANALYSIS,
	github: ANALYSIS,
	screening: "screening",
	technical: "technical",
};

/**
 * An interview of the kind, with its sections, notes, and the solutions the interviewer saved from
 * the coding question, none for a screening interview; null before it was invited to.
 */
async function readInterview(applicationId: ApplicationId, kind: (typeof INTERVIEW_KINDS)[number]) {
	const interview = await models.interviews.readByKind({ applicationId, kind });
	if (interview === null) return null;
	const [sections, notes, solutions] = await Promise.all([
		models.interviews.readSections(interview.id),
		models.interviews.readNotes(interview.id),
		models.interviews.readSolutions(interview.id),
	]);
	return { kind, value: { interview, sections, notes, solutions } };
}

/**
 * The manifest Egress writes beside each recording it uploads, named for the egress: its own
 * bookkeeping, not the call's, so it is left out of the listing (the rewinds still delete it,
 * with its folder).
 *   applications/7d3d/interviews/screening/EG_4dJacpthE27r.json
 */
const EGRESS_MANIFEST = /\/EG_[^/]+\.json$/u;

/**
 * Every file in the application's folders but Egress's manifests, listed by the entry it goes
 * under in the inspector's side list, the files of one entry together, in name order.
 */
async function listGroups(applicationId: ApplicationId): Promise<FileGroup[]> {
	const [[prompts, plans, own], kinds] = await Promise.all([
		Promise.all(folders(applicationId).map((folder) => listAll(folder))),
		interviewKinds(applicationId),
	]);
	const files = [
		...prompts.map((object) => promptEntry(object, applicationId)),
		...plans.map((object) => planEntry(object, applicationId)),
		...own
			.filter((object) => !EGRESS_MANIFEST.test(object.key))
			.map((object) => ownEntry(object, applicationId)),
	];
	/** The files grouped by name, each group's files in fileOrder, the groups in name order. */
	const byName = Map.groupBy(files, ({ name }) => name);
	return [...byName.entries()]
		.map(([name, members]) => ({
			name,
			section: sectionOf(name, kinds),
			updated: Math.max(...members.map(({ object }) => object.uploaded.getTime())),
			files: members
				.map(({ object }) => ({
					part: partOf(object.key),
					key: object.key,
					size: object.size,
					uploaded: object.uploaded.getTime(),
				}))
				.sort(fileOrder),
		}))
		.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/**
 * A group's files by their part, in PART_ORDER, and a part's files by when they were written, so
 * a call's three transcripts are numbered in the order the candidate joined:
 *   [audio 21:02, transcript 21:05, transcript 20:40] → [transcript 20:40, transcript 21:05, audio]
 */
function fileOrder(a: InspectedFile, b: InspectedFile): number {
	const byPart = PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part);
	if (byPart !== 0) return byPart;
	return a.uploaded - b.uploaded;
}

/** The kind of each of the application's interviews, by its id: 5e1a… → screening. */
async function interviewKinds(applicationId: ApplicationId): Promise<Map<string, InterviewKind>> {
	const interviews = await Promise.all(
		INTERVIEW_KINDS.map((kind) => models.interviews.readByKind({ applicationId, kind })),
	);
	return new Map(
		interviews
			.filter((interview) => interview !== null)
			.map((interview) => [interview.id, interview.kind]),
	);
}

/**
 * The first part of an entry's name of the assessment's files: its evaluation's requests
 * (assessment, assessment-attempt-2), or its archive (assessment/repo.bundle).
 */
const ASSESSMENT_ENTRY = /^assessment(-|\/|$)/u;

/**
 * The section an entry of files is listed under, from its name: the assessment's archive and
 * evaluation under the assessment, an interview's plan by the interview's kind, its calls by
 * theirs, anything else candidate analysis's prompts. A plan of an interview no longer there, or
 * calls of no kind we hold, are listed under the application.
 *   github/pick                                   → analysis
 *   assessment, assessment-attempt-2              → assessment
 *   assessment/repo.bundle                        → assessment
 *   interviews/5e1a/plan, 5e1a the screening one  → screening
 *   interviews/9f9f/plan, no such interview       → application
 *   calls/technical                               → technical
 */
function sectionOf(name: string, kinds: Map<string, InterviewKind>): Section {
	if (ASSESSMENT_ENTRY.test(name)) return ASSESSMENT;
	const [folder, interview] = name.split("/");
	if (interview === undefined) return ANALYSIS;
	if (folder === "calls") return callsSection(interview);
	if (folder !== "interviews") return ANALYSIS;
	const kind = kinds.get(interview);
	if (kind === undefined) return "application";
	return kind;
}

/** The section an interview's calls are listed under, by its kind; the application's for another. */
function callsSection(kind: string): Section {
	const named = z.enum(INTERVIEW_KINDS).safeParse(kind);
	if (!named.success) return "application";
	return named.data;
}

/** A file, and the entry of the side list it goes under. */
type Entry = { object: R2Object; name: string };

/**
 * A model request's file, under the request: its path in the prompts folder without the ending,
 * so a request's text, schema and whole request share one entry.
 *   prompts/7d3d/github/pick.txt           → github/pick
 *   prompts/7d3d/github/pick.schema.json   → github/pick
 */
function promptEntry(object: R2Object, applicationId: ApplicationId): Entry {
	return { object, name: nameOf(object.key, storage.prompts.folder(applicationId)) };
}

/**
 * An interview's plan, under the same entry as the prompt it was written from.
 *   interviews/7d3d/5e1a/plan.json         → interviews/5e1a/plan
 *   prompts/7d3d/interviews/5e1a/plan.txt  → interviews/5e1a/plan (promptEntry)
 */
function planEntry(object: R2Object, applicationId: ApplicationId): Entry {
	return { object, name: `interviews/${nameOf(object.key, storage.plans.root(applicationId))}` };
}

/**
 * A file of the application's own folder: one of the assessment's archive, each under its own
 * entry, as they are not one request's; any other, a call's, under its interview.
 */
function ownEntry(object: R2Object, applicationId: ApplicationId): Entry {
	if (object.key.startsWith(storage.assessment.folder(applicationId)))
		return archiveEntry(object, applicationId);
	return callEntry(object);
}

/**
 * A file of the assessment's archive, under its own name in the archive, without its ending.
 *   applications/7d3d/assessment/repo.bundle  → assessment/repo.bundle
 *   applications/7d3d/assessment/issues.json  → assessment/issues
 */
function archiveEntry(object: R2Object, applicationId: ApplicationId): Entry {
	return {
		object,
		name: `assessment/${nameOf(object.key, storage.assessment.folder(applicationId))}`,
	};
}

/**
 * A call's file, under its interview's calls: `calls/` and the kind its folder is named for, so
 * an interview's transcript, request, audio and cameras share one entry, however many times the
 * candidate joined, apart from the interview's row (`interview/<kind>`).
 *   applications/7d3d/interviews/screening/transcript-RM_9kFi.json  → calls/screening
 *   applications/7d3d/interviews/technical/audio-2026….ogg          → calls/technical
 */
function callEntry(object: R2Object): Entry {
	const folder = object.key.slice(0, object.key.lastIndexOf("/"));
	const kind = folder.slice(folder.lastIndexOf("/") + 1);
	return { object, name: `calls/${kind}` };
}

/** A file's group name: its key under the folder, without its part's ending. */
function nameOf(key: string, folder: string): string {
	const path = key.slice(folder.length);
	const ending = PARTS.find(([suffix]) => path.endsWith(suffix));
	if (ending === undefined) return path;
	const [suffix] = ending;
	return path.slice(0, -suffix.length);
}

/**
 * A call's own files, by how their name starts: each instance of the interview's room keeps its
 * transcript and last request apart, by its sid (agents/src/archive.ts):
 *   transcript-RM_9kFi.json → transcript;  request-RM_9kFi.json → request
 */
const CALL_FILES: [string, FilePart][] = [
	["transcript-", "transcript"],
	["request-", "request"],
];

/**
 * A file's part: a call's own file by how its name starts (CALL_FILES), anything else by its
 * name's ending (PARTS).
 *   …/interviews/screening/transcript-RM_9kFi.json → transcript
 *   prompts/7d3d/github/pick.schema.json          → schema
 */
function partOf(key: string): FilePart {
	const name = key.slice(key.lastIndexOf("/") + 1);
	const call = CALL_FILES.find(([start]) => name.startsWith(start) && name.endsWith(".json"));
	if (call !== undefined) {
		const [, part] = call;
		return part;
	}
	const ending = PARTS.find(([suffix]) => key.endsWith(suffix));
	if (ending === undefined) return "other";
	const [, part] = ending;
	return part;
}

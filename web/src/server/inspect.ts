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
 * organization's job, or the candidate's own application (requireDevApplication).
 */
"use server";

import {
	type ApplicationId,
	INTERVIEW_KINDS,
	type InterviewKind,
	type Stage,
	safe,
	storage,
} from "@xhire/common";
import type { Summary } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { bucket, deleteAll, listAll } from "@/server/bucket";
import { type DevTarget, requireDevApplication } from "@/server/scope";
import { workflows } from "@/server/workflows";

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
export type InspectedRecord = {
	/** The name it is listed by: `analysis/github`, `interview/screening`. */
	id: string;
	/** Where the inspector lists it. */
	section: Section;
	/** The row or rows, as they are read. */
	value: unknown;
};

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
export type InspectedFile = {
	/** What the file is. */
	part: FilePart;
	/** Its key in the bucket. */
	key: string;
	/** Its size, in bytes. */
	size: number;
	/** When it was written, in ms since the epoch. */
	uploaded: number;
};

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
export type FileGroup = {
	/** The path it is named by: `github/pick`, `calls/screening`. */
	name: string;
	/** Where the inspector lists it. */
	section: Section;
	/** When its newest file was written, in ms since the epoch. */
	updated: number;
	/** Its files, in fileOrder. */
	files: InspectedFile[];
};

/** Everything the inspector shows of one application. */
export type Inspection = {
	/** D1's rows on it. */
	records: InspectedRecord[];
	/** The bucket's files on it, grouped. */
	groups: FileGroup[];
};

/**
 * A file's content: JSON parsed, text as it is, a call's audio or camera as the address that
 * plays it (app/dev/files), or for anything else only what it is.
 */
export type FileContent =
	| {
			/** JSON that parsed. */
			kind: "json";
			/** What it parsed to. */
			value: unknown;
	  }
	| {
			/** A prompt, or JSON that did not parse. */
			kind: "text";
			/** The file's text, as it is. */
			text: string;
	  }
	| {
			/** A call's audio or camera. */
			kind: "media";
			/** The address that plays it (app/dev/files). */
			url: string;
	  }
	| {
			/** Anything else. */
			kind: "binary";
			/** Its size, in bytes. */
			size: number;
	  };

/**
 * The endings a file's part is read from, the longest first, as `.json` ends the others too: a request's
 * own files by their names in its folder (storage in @xhire/common), anything else by its extension.
 */
const PARTS: [string, FilePart][] = [
	["/prompt.txt", "prompt"],
	["/questions.json", "schema"],
	["/schema.json", "schema"],
	["/answer.json", "answer"],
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
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	/** D1 and the bucket are read side by side, as neither needs the other. */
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
 *   3. its folder in the bucket is deleted, with every file kept for it: what each model was sent,
 *      the interviews' plans and calls, and the assessment's archive;
 *   4. a `resume` is sent, which starts a fresh run, finding nothing done: analysis, then the
 *      invitation.
 *
 * The application, the candidate and their CV stay.
 */
export async function rewindToCandidateAnalysis(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	/** Steps 1 to 4, in that order: the run ended before anything it could write is deleted. */
	await workflows().application.terminate(checked.applicationId, REWIND_CANDIDATE_ANALYSIS_REASON);
	await models.dev.rewindToCandidateAnalysis(checked.applicationId);
	await deleteAll([storage.applications.folder(checked.applicationId)]);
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
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	/** Step 1: nothing has changed yet when one not analyzed is refused. */
	const analyzed = await models.dev.isAnalysisDone(checked.applicationId);
	if (!analyzed)
		throw new Error("Not analyzed yet: rewind the application to candidate analysis instead");
	/** Steps 2 to 5, in that order: the run ended before anything it could write is deleted. */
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
 *   4. every file since the invitation is deleted from the bucket: the screening interview's calls,
 *      what evaluating and summarising it sent, the technical interview's folder, and the assessment's;
 *      the screening interview's plan and its prompt stay;
 *   5. a `resume` is sent, which starts a fresh run, finding the candidate invited: it waits for
 *      the call.
 *
 * What analysis wrote stays, and so do the application, the candidate and their CV.
 */
export async function rewindPostScreeningInterviewInvitation(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	const applicationId = checked.applicationId;
	/** Step 1: nothing has changed yet when one with no screening interview is refused. */
	const screening = await models.interviews.readByKind({ applicationId, kind: "screening" });
	if (screening === null)
		throw new Error(
			"No screening interview yet: rewind to before the screening interview's plan instead",
		);
	/** Steps 2 to 5, in that order: the run ended before anything it could write is wiped. */
	await workflows().application.terminate(
		checked.applicationId,
		REWIND_POST_SCREENING_INTERVIEW_INVITATION_REASON,
	);
	await models.dev.rewindPostScreeningInterviewInvitation({
		applicationId: checked.applicationId,
		now: Date.now(),
	});
	await deleteAll([
		INTERVIEWS.screening.calls.folder(applicationId),
		INTERVIEWS.screening.prompts.evaluation.folder(applicationId),
		INTERVIEWS.screening.prompts.summary.folder(applicationId),
		INTERVIEWS.technical.folder(applicationId),
		storage.applications.assessment.folder(applicationId),
	]);
	await workflows().application.signal(applicationId, "resume", {});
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
 *   4. the files after it are deleted from the bucket: what evaluating and summarising it sent, the
 *      technical interview's folder, and the assessment's; the screening interview's calls, transcript
 *      included, and its plan stay;
 *   5. a `resume` is sent, which starts a fresh run, finding the interview ended and its charge
 *      held: it evaluates it again.
 *
 * What analysis wrote stays, and so do the application, the candidate and their CV.
 */
export async function rewindPreScreeningEvaluation(target: DevTarget): Promise<void> {
	/** The application, refused unless this user may act on it. */
	const checked = await requireDevApplication(target);
	const applicationId = checked.applicationId;
	/** Step 1: nothing has changed yet when an interview not ended is refused. */
	const screening = await models.interviews.readByKind({ applicationId, kind: "screening" });
	if (screening?.status !== "completed")
		throw new Error(
			"The screening interview has not ended yet: there is nothing to evaluate again",
		);
	/** Steps 2 to 5, in that order: the run ended before anything it could write is deleted. */
	await workflows().application.terminate(applicationId, REWIND_PRE_SCREENING_EVALUATION_REASON);
	await models.dev.rewindPreScreeningEvaluation(applicationId);
	await deleteAll([
		INTERVIEWS.screening.prompts.evaluation.folder(applicationId),
		INTERVIEWS.screening.prompts.summary.folder(applicationId),
		INTERVIEWS.technical.folder(applicationId),
		storage.applications.assessment.folder(applicationId),
	]);
	await workflows().application.signal(applicationId, "resume", {});
}

/** Each interview's folder, by its kind (storage in @xhire/common). */
const INTERVIEWS = storage.applications.interviews;

/** One of the application's files in the bucket; a key outside its folders is refused. */
export async function inspectFile(target: DevTarget & { key: string }): Promise<FileContent> {
	/** The application, refused unless this user may act on it, and the key the browser sent. */
	const checked = await requireDevApplication(target);
	const key = z.string().parse(target.key);
	/** Only a key inside its folder, and with no way out of it. */
	const inside = isInside(key, storage.applications.folder(checked.applicationId));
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
 * Whether a key is inside a folder, its own name included, and never one that only starts the same:
 *   ("applications/0b6f/assessment/repo.bundle", "applications/0b6f") → true
 *   ("applications/0b6f-other/cv.txt", "applications/0b6f")            → false
 */
function isInside(key: string, folder: string): boolean {
	if (!key.startsWith(folder)) return false;
	/** What follows the folder's name decides: "/cv.txt" → inside, "-other/cv.txt" → not. */
	const after = key.slice(folder.length);
	return after === "" || after.startsWith("/");
}

/**
 * The application's folders written from the screening interview on, all in its own folder: both
 * interviews' (their plans, calls and prompts), and the assessment's (its archive, and what evaluating
 * it sent Clef). What analysis sent Clef stays.
 *   applications/<application>/interviews
 *   applications/<application>/assessment
 */
function analyzedFolders(applicationId: ApplicationId): string[] {
	return [
		storage.applications.interviews.folder(applicationId),
		storage.applications.assessment.folder(applicationId),
	];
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
 * the assessment's submission and its evaluation, each stage's summary, then what it cost (model
 * usage) and what it was charged (transactions). A part not there yet is left out.
 */
async function readRecords(
	applicationId: ApplicationId,
	applicant: unknown,
): Promise<InspectedRecord[]> {
	/** Every table is read side by side, as none needs another. */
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
		models.assessments.submissions.readSubmission(applicationId),
		models.assessments.evaluations.readEvaluation(applicationId),
		models.summaries.ofApplication(applicationId),
		models.usage.ofApplication(applicationId),
		models.transactions.readApplicationCharges(applicationId),
	]);
	/**
	 * What candidate analysis read and wrote, each interview the candidate was invited to, and the
	 * assessment they submitted, each under its stage; a part not there yet is left out.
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
			id: `summaries/${summary.subject}`,
			section: SECTION_BY_SUBJECT[summary.subject],
			value: summary,
		})),
	];
	/** The application first, what it cost and was charged last, the stages between. */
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

/** The section each summary is listed in: the stage it summarises. */
const SECTION_BY_SUBJECT: Record<Summary["subject"], Section> = {
	cv: ANALYSIS,
	linkedin: ANALYSIS,
	github: ANALYSIS,
	assessment: ASSESSMENT,
	screening: "screening",
	technical: "technical",
};

/**
 * An interview of the kind, with its sections, notes, and the solutions the interviewer saved from
 * the coding question, none for a screening interview; null before it was invited to.
 */
async function readInterview(applicationId: ApplicationId, kind: (typeof INTERVIEW_KINDS)[number]) {
	/** An interview never invited to has nothing else to read. */
	const interview = await models.interviews.readByKind({ applicationId, kind });
	if (interview === null) return null;
	/** Its three tables are read side by side, as none needs another. */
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
 * Every file in the application's folder but Egress's manifests, listed by the entry it goes
 * under in the inspector's side list, the files of one entry together, in name order.
 */
async function listGroups(applicationId: ApplicationId): Promise<FileGroup[]> {
	/** Each file but Egress's manifests, with the entry it goes under. */
	const objects = await listAll(storage.applications.folder(applicationId));
	const files = objects
		.filter((object) => !EGRESS_MANIFEST.test(object.key))
		.map((object) => findEntry(object, applicationId));
	/** The files grouped by name, each group's files in fileOrder, the groups in name order. */
	return [...groupByEntry(files).entries()]
		.map(([name, { section, members }]) => ({
			name,
			section,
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
	/** Different parts go by PART_ORDER: transcript (0) before audio (5) → 0 − 5 = −5, a first. */
	const byPart = PART_ORDER.indexOf(a.part) - PART_ORDER.indexOf(b.part);
	if (byPart !== 0) return byPart;
	/** The same part goes oldest first: written at 1000 and 3000 ms → 1000 − 3000 = −2000, a first. */
	return a.uploaded - b.uploaded;
}

/** A file, the entry of the side list it goes under, and the section that entry is listed in. */
type Entry = {
	/** The file, as the bucket lists it. */
	object: R2Object;
	/** The entry it goes under. */
	name: string;
	/** The section that entry is listed in. */
	section: Section;
};

/** An entry's files, and the section it is listed in. */
type EntryGroup = {
	/** The section it is listed in. */
	section: Section;
	/** Its files. */
	members: Entry[];
};

/**
 * The files by the entry they go under, each entry with the section its files say, in the order first met:
 *   [github/pick.txt, cv.txt, github/pick.schema.json] → { github/pick: 2 files, cv: 1 }
 */
function groupByEntry(files: readonly Entry[]): Map<string, EntryGroup> {
	return files.reduce((groups, entry) => {
		const group = groups.get(entry.name);
		if (group === undefined) groups.set(entry.name, { section: entry.section, members: [entry] });
		else group.members.push(entry);
		return groups;
	}, new Map<string, EntryGroup>());
}

/**
 * The entry a file of the application's folder goes under, by the folder it is in (storage in
 * @xhire/common), so a request's files (its text, questions or schema, whole requests and answer) share
 * one, its folder's, and an interview's calls one however many times the candidate joined:
 *   …/analysis/prompts/github/pick/questions.json         → github/pick                 analysis
 *   …/analysis/prompts/summary/cv/answer.json             → summary/cv                  analysis
 *   …/assessment/prompts/evaluation/prompt.txt            → assessment                  assessment
 *   …/assessment/prompts/summary/prompt.txt               → assessment/summary          assessment
 *   …/assessment/issues.json                              → assessment/issues           assessment
 *   …/interviews/screening/plan.json                      → interviews/screening/plan   screening
 *   …/interviews/screening/prompts/plan/attempt-2.json    → interviews/screening/plan   screening
 *   …/interviews/technical/calls/audio-2026….ogg          → calls/technical             technical
 *   anything else                                         → its path in the folder      application
 */
function findEntry(object: R2Object, applicationId: ApplicationId): Entry {
	const key = object.key;
	const application = storage.applications;
	/** A request analysis sent goes under its own folder's name. */
	if (isInside(key, application.analysis.prompts.folder(applicationId)))
		return {
			object,
			name: requestOf(key, application.analysis.prompts.folder(applicationId)),
			section: ANALYSIS,
		};
	/** The assessment's summary is a request of its own, listed apart from its evaluation. */
	if (isInside(key, application.assessment.prompts.summary.folder(applicationId)))
		return { object, name: "assessment/summary", section: ASSESSMENT };
	/** The assessment's evaluation is one request, listed as the assessment; its other files by name. */
	if (isInside(key, application.assessment.prompts.folder(applicationId)))
		return { object, name: ASSESSMENT, section: ASSESSMENT };
	if (isInside(key, application.assessment.folder(applicationId)))
		return {
			object,
			name: `assessment/${nameOf(key, application.assessment.folder(applicationId))}`,
			section: ASSESSMENT,
		};
	/** What is left is an interview's, found by its folder, or the application's own. */
	const kind = INTERVIEW_KINDS.find((each) =>
		isInside(key, application.interviews[each].folder(applicationId)),
	);
	if (kind === undefined)
		return { object, name: nameOf(key, application.folder(applicationId)), section: "application" };
	return { object, name: interviewEntry(key, applicationId, kind), section: kind };
}

/**
 * The entry of a file in an interview's folder: its calls together, each request's files together, and
 * its plan beside the request that wrote it:
 *   …/screening/calls/transcript-RM_9kFi.json          → calls/screening
 *   …/screening/plan.json                              → interviews/screening/plan
 *   …/screening/prompts/plan/prompt.txt                → interviews/screening/plan
 *   …/technical/prompts/evaluation/review/answer.json  → interviews/technical/evaluation/review
 *   …/technical/prompts/summary/answer.json            → interviews/technical/summary
 */
function interviewEntry(key: string, applicationId: ApplicationId, kind: InterviewKind): string {
	/** A call's files share one entry, however many times the candidate joined. */
	const interview = storage.applications.interviews[kind];
	if (isInside(key, interview.calls.folder(applicationId))) return `calls/${kind}`;
	/** A request's files share its folder's name; anything else goes by its own. */
	const prompts = interview.prompts.folder(applicationId);
	if (isInside(key, prompts)) return `interviews/${kind}/${requestOf(key, prompts)}`;
	return `interviews/${kind}/${nameOf(key, interview.folder(applicationId))}`;
}

/**
 * The request a file in a prompts folder belongs to: the folder it is in, under the prompts folder:
 *   (…/analysis/prompts/github/pick/questions.json, …/analysis/prompts) → github/pick
 */
function requestOf(key: string, prompts: string): string {
	const path = key.slice(prompts.length + 1);
	return path.slice(0, path.lastIndexOf("/"));
}

/**
 * A file's group name: its key under the folder, without the slash after it or its part's ending:
 *   (…/assessment/issues.json, …/assessment) → issues
 *   (…/assessment/repo.bundle, …/assessment) → repo.bundle
 */
function nameOf(key: string, folder: string): string {
	/** Its path under the folder, the slash after the folder's name skipped. */
	const path = key.slice(folder.length + 1);
	/** A file of no known part keeps its whole name. */
	const ending = PARTS.find(([suffix]) => path.endsWith(suffix));
	if (ending === undefined) return path;
	const [suffix] = ending;
	return path.slice(0, -suffix.length);
}

/**
 * The files named for what they are of, by how their name starts: each instance of a call's room keeps
 * its transcript and last request apart, by its sid (agents/src/archive.ts), and the plan's request keeps
 * each attempt's whole request apart, by its number:
 *   transcript-RM_9kFi.json → transcript;  request-RM_9kFi.json → request;  attempt-2.json → request
 */
const CALL_FILES: [string, FilePart][] = [
	["transcript-", "transcript"],
	["request-", "request"],
	["attempt-", "request"],
];

/**
 * A file's part: a call's own file by how its name starts (CALL_FILES), anything else by its
 * name's ending (PARTS).
 *   …/interviews/screening/transcript-RM_9kFi.json → transcript
 *   prompts/7d3d/github/pick.schema.json          → schema
 */
function partOf(key: string): FilePart {
	/** A call's own JSON file goes by how its name starts. */
	const name = key.slice(key.lastIndexOf("/") + 1);
	const call = CALL_FILES.find(([start]) => name.startsWith(start) && name.endsWith(".json"));
	if (call !== undefined) {
		const [, part] = call;
		return part;
	}
	/** Anything else goes by its ending; a file of no known ending is `other`. */
	const ending = PARTS.find(([suffix]) => key.endsWith(suffix));
	if (ending === undefined) return "other";
	const [, part] = ending;
	return part;
}

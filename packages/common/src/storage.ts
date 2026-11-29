/**
 * Where we keep every file, in our private buckets, a deployment's each (`xhire`, `xhire-preview`:
 * BUCKET_BY_DEPLOYMENT), and our public one (`xhire-assets`): the one place a bucket or a path is
 * written, which every workspace reads, so either is changed here and nowhere else. Pure, so a
 * workflow may name its keys.
 *
 * A change here only moves where new files go: what is already stored stays under its old key until
 * it is copied, so a path changed is a data migration too. test/storage.test.ts pins each path, so
 * none changes by accident.
 *
 * `storage` is shaped as the bucket is: each folder an object, holding its `folder` and what is in it, so
 * `storage.applications.analysis.prompts.cv.questions(id)` is applications/<id>/analysis/prompts/cv/
 * questions.json. Everything an application keeps lives in its folder, and each request a model was sent
 * about a part of it in a folder of its own in that part's `prompts`:
 *
 *   applications/0b6f…
 *   ├── analysis/prompts
 *   │   ├── cv                       prompt.txt, questions.json, answer.json
 *   │   ├── linkedin                 prompt.txt, questions.json, answer.json
 *   │   └── github
 *   │       ├── pick                 prompt.txt, questions.json, answer.json
 *   │       ├── pull-requests        prompt.txt, questions.json, answer.json
 *   │       └── repositories/ledger  prompt.txt, questions.json, answer.json
 *   ├── assessment                   repo.bundle, issues.json, pulls.json, head.tar.gz
 *   │   └── prompts/evaluation       prompt.txt, questions.json, answer.json
 *   └── interviews
 *       ├── screening                plan.json
 *       │   ├── calls                transcript-RM_9kFi.json, request-RM_9kFi.json, audio-…, camera-…,
 *       │   │                        final.mp4 and what builds it
 *       │   └── prompts
 *       │       ├── plan             prompt.txt, schema.json, attempt-1.json, attempt-2.json
 *       │       └── evaluation       prompt.txt, questions.json, answer.json
 *       └── technical                plan.json
 *           ├── calls                transcript-…, request-…, editor-RM_7aQz.json, audio-…, camera-…,
 *           │                        final.mp4 and what builds it
 *           └── prompts
 *               ├── plan             prompt.txt, schema.json, attempt-1.json
 *               └── evaluation
 *                   ├── review       prompt.txt, questions.json, answer.json
 *                   └── coding       prompt.txt, questions.json, answer.json
 *
 *   agent/8e76…/prompts              turn-1.json, turn-2.json, …
 *
 *   playground/calls/5d1c…           transcript-…, request-…, audio-…, camera-…, final.mp4 and what
 *                                    builds it
 *
 * A request to Clef keeps what it read (prompt.txt), the questions it answered (questions.json) and, once
 * it answers, what it answered (answer.json); one to Claude for a plan keeps what Sonnet read, the JSON
 * schema it answered in, and each attempt's whole request as sent. An application has one interview of
 * each kind, so its interviews go by kind; the recruiter's agent sessions and the admin's playground
 * calls belong to no application.
 *
 * Each stage's summary is a request to Claude about that stage, so it sits in that stage's `prompts`:
 * …/analysis/prompts/summary/cv, …/assessment/prompts/summary, …/interviews/screening/prompts/summary.
 *
 * Every key is joined onto its folder's (`join`), never pasted together, and every file has a function
 * named for it, so no caller writes a path.
 */
import { entries } from "remeda";

import type { Deployment } from "@/hosts";
import type { ApplicationId, CvId, PlaygroundCallId, SessionId, UserId } from "@/ids";
import type { InterviewKind } from "@/interview";

/** The folder of everything an application keeps of its own. */
const APPLICATIONS = "applications";

/** The folder of the recruiter's agent sessions, which belong to no application. */
const AGENT = "agent";

/** The folder of the admin's playground, whose test calls belong to no application. */
const PLAYGROUND = "playground";

/** The folder, within a part's, of the requests a model was sent about it. */
const PROMPTS = "prompts";

/** A name that comes from outside, as a GitHub repository's: letters, digits, ".", "_" and "-". */
const SAFE_NAME = /^[A-Za-z0-9._-]+$/u;

/** Names that would climb the path. */
const RELATIVE = new Set([".", ".."]);

/** The slashes at a part's ends, which joining puts back once between parts. */
const EDGE_SLASHES = /^\/+|\/+$/gu;

/** How many digits a final video's segment number is padded to in its key. */
const SEGMENT_DIGITS = 4;

/** The file of a call that is written again as the call goes on: its last request, its transcript. */
export type CallRecord = "request" | "transcript" | "editor";

/** The files of one request to Clef, by what each holds. */
export type ClefFiles = {
	/** What Clef read: …/prompt.txt */
	prompt: string;
	/** The questions it answered: …/questions.json */
	questions: string;
	/** What it answered: …/answer.json */
	answer: string;
};

/**
 * A key from its parts, joined by one "/" as a POSIX path's are, whatever slashes a part brought at its
 * ends, and an empty part dropped. A folder's key is the prefix of everything in it, with no slash after:
 *   ("applications", "0b6f…", "assessment", "head.tar.gz") → applications/0b6f…/assessment/head.tar.gz
 *   ("applications/0b6f…/", "/interviews")                  → applications/0b6f…/interviews
 */
function join(...parts: readonly string[]): string {
	return parts
		.map((part) => part.replace(EDGE_SLASHES, ""))
		.filter((part) => part !== "")
		.join("/");
}

/** Our private buckets, one per deployment, each holding everything `storage` names. */
export const BUCKETS = ["xhire", "xhire-preview"] as const;

/** One of our private buckets: `xhire` or `xhire-preview`. */
export type BucketName = (typeof BUCKETS)[number];

/**
 * Each deployment's private bucket (@xhire/common, DEPLOYMENTS), the same keys in each; the local
 * stack has main's alone, through r2dev:
 *   main    → xhire
 *   preview → xhire-preview
 */
export const BUCKET_BY_DEPLOYMENT: Record<Deployment, BucketName> = {
	main: "xhire",
	preview: "xhire-preview",
};

/**
 * A name from outside, as it may go in a key; one that would leave its folder, or holds anything but a
 * name's characters, throws:
 *   "ledger" → ledger;  ".." → throws;  "a/b" → throws
 */
function checkName(name: string): string {
	if (!SAFE_NAME.test(name) || RELATIVE.has(name))
		throw new Error(`A key takes no name ${JSON.stringify(name)}`);
	return name;
}

/**
 * A request to Clef: its folder, and each of its files in it, all found from the folder's own arguments:
 *   buildClefRequest((id) => …/analysis/prompts/cv).questions("0b6f…") → …/analysis/prompts/cv/questions.json
 */
function buildClefRequest<A extends unknown[]>(folder: (...args: A) => string) {
	const prompt = (...args: A): string => join(folder(...args), "prompt.txt");
	const questions = (...args: A): string => join(folder(...args), "questions.json");
	const answer = (...args: A): string => join(folder(...args), "answer.json");
	return {
		/** Its folder. */
		folder,
		/** What Clef read: …/prompt.txt */
		prompt,
		/** The questions it answered: …/questions.json */
		questions,
		/** What it answered: …/answer.json */
		answer,
		/** All three, as `judge` keeps them. */
		files: (...args: A): ClefFiles => ({
			prompt: prompt(...args),
			questions: questions(...args),
			answer: answer(...args),
		}),
	};
}

/** The keys of one request to Claude, asked again while its answer breaks a rule, by its application. */
export type ClaudeRequestKeys = {
	/** Its folder. */
	folder: (applicationId: ApplicationId) => string;
	/** What Claude read: …/prompt.txt */
	prompt: (applicationId: ApplicationId) => string;
	/** The JSON schema it answered in: …/schema.json */
	schema: (applicationId: ApplicationId) => string;
	/** One attempt's whole request, as sent: ("0b6f…", 2) → …/attempt-2.json */
	attempt: (applicationId: ApplicationId, attempt: number) => string;
	/** Claude's whole answer: …/answer.json */
	answer: (applicationId: ApplicationId) => string;
};

/**
 * A request to Claude, asked again while its answer breaks a rule: its folder, named in `parent`, and
 * each of its files:
 *   buildClaudeRequest(prompts, "plan").attempt("0b6f…", 2) → …/prompts/plan/attempt-2.json
 */
function buildClaudeRequest(
	parent: (applicationId: ApplicationId) => string,
	name: string,
): ClaudeRequestKeys {
	const folder = (applicationId: ApplicationId): string => join(parent(applicationId), name);
	return {
		/** Its folder. */
		folder,
		/** What Claude read: …/prompt.txt */
		prompt: (applicationId: ApplicationId): string => join(folder(applicationId), "prompt.txt"),
		/** The JSON schema it answered in: …/schema.json */
		schema: (applicationId: ApplicationId): string => join(folder(applicationId), "schema.json"),
		/** One attempt's whole request, as sent: ("0b6f…", 2) → …/attempt-2.json */
		attempt: (applicationId: ApplicationId, attempt: number): string =>
			join(folder(applicationId), `attempt-${attempt}.json`),
		/** Claude's whole answer: …/answer.json */
		answer: (applicationId: ApplicationId): string => join(folder(applicationId), "answer.json"),
	};
}

/** Where the sources' summaries are kept: …/analysis/prompts/summary */
function sourceSummariesFolder(applicationId: ApplicationId): string {
	return join(storage.applications.analysis.prompts.folder(applicationId), "summary");
}

/**
 * What every interview's folder holds, whatever its kind: its plan, its calls, and the requests that wrote
 * its plan and summary, each in applications/0b6f…/interviews/<kind>:
 *   ("screening").plan("0b6f…") → applications/0b6f…/interviews/screening/plan.json
 */
function buildInterview(kind: InterviewKind) {
	const folder = (applicationId: ApplicationId): string =>
		join(storage.applications.interviews.folder(applicationId), kind);
	const calls = (applicationId: ApplicationId): string => join(folder(applicationId), "calls");
	const prompts = (applicationId: ApplicationId): string => join(folder(applicationId), PROMPTS);
	return {
		/** …/interviews/screening */
		folder,
		/** The plan the agent holds the call by: …/interviews/screening/plan.json */
		plan: (applicationId: ApplicationId): string => join(folder(applicationId), "plan.json"),
		/** Its calls, each file named for its room's instance. */
		calls: {
			/** …/interviews/screening/calls */
			folder: calls,
			/** A record written again as the call goes on, by its room's sid: …/calls/transcript-RM_9kFi.json */
			record: (applicationId: ApplicationId, record: CallRecord, room: string): string =>
				join(calls(applicationId), `${record}-${room}.json`),
			/** Both voices, mixed, as Egress names them, {utc} its own: …/calls/audio-{utc} */
			audio: (applicationId: ApplicationId): string => join(calls(applicationId), "audio-{utc}"),
			/** The candidate's camera, as Egress names it: …/calls/camera-TR_1-{utc} */
			camera: (applicationId: ApplicationId, track: string): string =>
				join(calls(applicationId), `camera-${track}-{utc}`),
		},
		/** The requests sent about it: to write its plan, to summarise it, and to evaluate its call. */
		prompts: {
			/** …/interviews/screening/prompts */
			folder: prompts,
			/** The request for the plan: …/interviews/screening/prompts/plan */
			plan: buildClaudeRequest(prompts, "plan"),
			/** The request for its summary: …/interviews/screening/prompts/summary */
			summary: buildClaudeRequest(prompts, "summary"),
		},
	};
}

/** What evaluating an interview of this kind sent Clef: …/interviews/screening/prompts/evaluation */
function evaluationFolder(kind: InterviewKind) {
	return (applicationId: ApplicationId): string =>
		join(storage.applications.interviews[kind].prompts.folder(applicationId), "evaluation");
}

/** The screening interview's folder, its call judged in one request. */
const screening = buildInterview("screening");

/** The technical interview's folder, its call judged in a request per half. */
const technical = buildInterview("technical");

/**
 * Each kind of file we keep, and where it goes, shaped as the bucket is. Each key is joined onto its
 * folder's, read from here by name (`storage.applications.folder(…)`, never `this`, which a function handed
 * on as a value loses), so a folder moved moves everything in it. Each says it returns a string, which lets
 * it read `storage` while `storage` is still being written.
 */
export const storage = {
	/** Every application's own folder, in the private bucket. */
	applications: {
		/** applications */
		root: APPLICATIONS,
		/** One application's: applications/0b6f… */
		folder: (applicationId: ApplicationId): string => join(APPLICATIONS, applicationId),

		/** What analysing the candidate's sources sent Clef. */
		analysis: {
			/** applications/0b6f…/analysis */
			folder: (applicationId: ApplicationId): string =>
				join(storage.applications.folder(applicationId), "analysis"),
			/** A request per source. */
			prompts: {
				/** applications/0b6f…/analysis/prompts */
				folder: (applicationId: ApplicationId): string =>
					join(storage.applications.analysis.folder(applicationId), PROMPTS),
				/** Their CV: …/analysis/prompts/cv */
				cv: buildClefRequest((applicationId: ApplicationId): string =>
					join(storage.applications.analysis.prompts.folder(applicationId), "cv"),
				),
				/** Their LinkedIn: …/analysis/prompts/linkedin */
				linkedin: buildClefRequest((applicationId: ApplicationId): string =>
					join(storage.applications.analysis.prompts.folder(applicationId), "linkedin"),
				),
				/** Each source's summary, in a request of its own. */
				summary: {
					/** …/analysis/prompts/summary */
					folder: sourceSummariesFolder,
					/** …/analysis/prompts/summary/cv */
					cv: buildClaudeRequest(sourceSummariesFolder, "cv"),
					/** …/analysis/prompts/summary/linkedin */
					linkedin: buildClaudeRequest(sourceSummariesFolder, "linkedin"),
					/** …/analysis/prompts/summary/github */
					github: buildClaudeRequest(sourceSummariesFolder, "github"),
				},
				/** Their GitHub, in three requests of its own. */
				github: {
					/** …/analysis/prompts/github */
					folder: (applicationId: ApplicationId): string =>
						join(storage.applications.analysis.prompts.folder(applicationId), "github"),
					/** Picking the repositories to read closely: …/analysis/prompts/github/pick */
					pick: buildClefRequest((applicationId: ApplicationId): string =>
						join(storage.applications.analysis.prompts.github.folder(applicationId), "pick"),
					),
					/** Their pull requests: …/analysis/prompts/github/pull-requests */
					pullRequests: buildClefRequest((applicationId: ApplicationId): string =>
						join(
							storage.applications.analysis.prompts.github.folder(applicationId),
							"pull-requests",
						),
					),
					/** Each repository read closely. */
					repositories: {
						/** …/analysis/prompts/github/repositories */
						folder: (applicationId: ApplicationId): string =>
							join(
								storage.applications.analysis.prompts.github.folder(applicationId),
								"repositories",
							),
						/**
						 * One, by its name, which comes from GitHub, so a bad one throws:
						 *   ("0b6f…", "ledger") → …/analysis/prompts/github/repositories/ledger
						 */
						repository: buildClefRequest((applicationId: ApplicationId, name: string): string =>
							join(
								storage.applications.analysis.prompts.github.repositories.folder(applicationId),
								checkName(name),
							),
						),
					},
				},
			},
		},

		/** The submission's archive, and what evaluating it sent Clef. */
		assessment: {
			/** applications/0b6f…/assessment */
			folder: (applicationId: ApplicationId): string =>
				join(storage.applications.folder(applicationId), "assessment"),
			/** The repository as submitted, every branch and tag: …/assessment/repo.bundle */
			bundle: (applicationId: ApplicationId): string =>
				join(storage.applications.assessment.folder(applicationId), "repo.bundle"),
			/** Its issues, as GitHub lists them: …/assessment/issues.json */
			issues: (applicationId: ApplicationId): string =>
				join(storage.applications.assessment.folder(applicationId), "issues.json"),
			/** Its pull requests, as GitHub lists them: …/assessment/pulls.json */
			pulls: (applicationId: ApplicationId): string =>
				join(storage.applications.assessment.folder(applicationId), "pulls.json"),
			/** Its default branch, for a call to download once: …/assessment/head.tar.gz */
			head: (applicationId: ApplicationId): string =>
				join(storage.applications.assessment.folder(applicationId), "head.tar.gz"),
			/** What evaluating it sent Clef. */
			prompts: {
				/** applications/0b6f…/assessment/prompts */
				folder: (applicationId: ApplicationId): string =>
					join(storage.applications.assessment.folder(applicationId), PROMPTS),
				/** The one request about the submission: …/assessment/prompts/evaluation */
				evaluation: buildClefRequest((applicationId: ApplicationId): string =>
					join(storage.applications.assessment.prompts.folder(applicationId), "evaluation"),
				),
				/** The request for its summary: …/assessment/prompts/summary */
				summary: buildClaudeRequest(
					(applicationId: ApplicationId): string =>
						storage.applications.assessment.prompts.folder(applicationId),
					"summary",
				),
			},
		},

		/** Its interviews, one folder per kind (`buildInterview`). */
		interviews: {
			/** applications/0b6f…/interviews */
			folder: (applicationId: ApplicationId): string =>
				join(storage.applications.folder(applicationId), "interviews"),
			/**
			 * An interview's final video and what builds it, beside its recordings, by the calls folder they
			 * are kept in (`calls.folder`), the one thing the activities building it hand on. None is named
			 * as a recording is (audio-<17 digits>, camera-…-<17 digits>), so none is read as one.
			 */
			video: {
				/** <calls>/final.mp4 */
				final: (folder: string): string => join(folder, "final.mp4"),
				/** <calls>/timeline.json */
				timeline: (folder: string): string => join(folder, "timeline.json"),
				/** <calls>/audio.m4a */
				audio: (folder: string): string => join(folder, "audio.m4a"),
				/** What shows while the camera is off: <calls>/slate.svg */
				slate: (folder: string): string => join(folder, "slate.svg"),
				/** { folder, index: 7 } → <calls>/segment-0007.mp4 */
				segment: ({ folder, index }: { folder: string; index: number }): string =>
					join(folder, `segment-${String(index).padStart(SEGMENT_DIGITS, "0")}.mp4`),
			},
			/** The screening interview's: …/interviews/screening */
			screening: {
				...screening,
				prompts: {
					...screening.prompts,
					/** The call's one request to Clef: …/interviews/screening/prompts/evaluation */
					evaluation: buildClefRequest(evaluationFolder("screening")),
				},
			},
			/** The technical interview's: …/interviews/technical */
			technical: {
				...technical,
				prompts: {
					...technical.prompts,
					/** What evaluating the call sent Clef, a request per half. */
					evaluation: {
						/** …/interviews/technical/prompts/evaluation */
						folder: evaluationFolder("technical"),
						/** The assessment review: …/technical/prompts/evaluation/review */
						review: buildClefRequest((applicationId: ApplicationId): string =>
							join(evaluationFolder("technical")(applicationId), "review"),
						),
						/** The coding question: …/technical/prompts/evaluation/coding */
						coding: buildClefRequest((applicationId: ApplicationId): string =>
							join(evaluationFolder("technical")(applicationId), "coding"),
						),
					},
				},
			},
		},
	},

	/**
	 * The admin's playground calls, which test our voice agent end to end and belong to no
	 * application, in the private bucket: each call's folder holds what an interview's calls folder
	 * does (its records, its recordings, and its final video and what builds it, `video` above).
	 */
	playground: {
		/** One call's: playground/calls/5d1c… */
		folder: (callId: PlaygroundCallId): string => join(PLAYGROUND, "calls", callId),
		/** A record written again as the call goes on, by its room's sid: …/transcript-RM_9kFi.json */
		record: (callId: PlaygroundCallId, record: CallRecord, room: string): string =>
			join(storage.playground.folder(callId), `${record}-${room}.json`),
		/** Both voices, mixed, as Egress names them, {utc} its own: …/audio-{utc} */
		audio: (callId: PlaygroundCallId): string =>
			join(storage.playground.folder(callId), "audio-{utc}"),
		/** The caller's camera, as Egress names it: …/camera-TR_1-{utc} */
		camera: (callId: PlaygroundCallId, track: string): string =>
			join(storage.playground.folder(callId), `camera-${track}-{utc}`),
	},

	/** The recruiter's agent sessions, which belong to no application, in the private bucket. */
	agent: {
		/** One session's: agent/8e76… */
		folder: (sessionId: SessionId): string => join(AGENT, sessionId),
		/** What it sent Claude, a request per turn. */
		prompts: {
			/** agent/8e76…/prompts */
			folder: (sessionId: SessionId): string => join(storage.agent.folder(sessionId), PROMPTS),
			/** One turn's whole request, as sent, by its number: ("8e76…", 12) → agent/8e76…/prompts/turn-12.json */
			turn: (sessionId: SessionId, turn: number): string =>
				join(storage.agent.prompts.folder(sessionId), `turn-${turn}.json`),
		},
	},

	/** A candidate's CV, in the private bucket: cvs/3f9a…/8c2e….pdf */
	cvs: {
		file: (userId: UserId, id: CvId) => join("cvs", userId, `${id}.pdf`),
	},

	/** Our library of questions, in the private bucket, a folder per provider. */
	questions: {
		/** LeetCode's: questions/leetcode */
		leetcode: join("questions", "leetcode"),
		/** All of LeetCode's in one archive, beside that folder: questions/leetcode.tar.gz */
		archive: join("questions", "leetcode.tar.gz"),
		/** One of a question's files, its images among them: questions/leetcode/two-sum/e16f.png */
		file: (source: string, sourceId: string, file: string) =>
			join("questions", source, sourceId, file),
	},

	/** Our library of curated assessments, in the private bucket. */
	assessments: {
		/** One folder each, by slug: assessments/curated */
		curated: join("assessments", "curated"),
		/** All of them in one archive, beside that folder: assessments/curated.tar.gz */
		archive: join("assessments", "curated.tar.gz"),
	},

	/** Temporal's large payloads, in the private bucket: temporal/payloads/4c1d… */
	temporal: {
		payload: (id: string) => join("temporal", "payloads", id),
	},

	/**
	 * Terraform's state, in the private bucket: the VPS's (infra/) at terraform/vps.tfstate.
	 * infra/main.tf's backend names this key too, as HCL cannot read it from here, so the two
	 * change together.
	 */
	terraform: {
		state: join("terraform", "vps.tfstate"),
	},

	/**
	 * The VPS's backups, in the private bucket: Postgres's two databases each night and before each
	 * delivery, one folder per backup, every one of the last 30 days kept:
	 * backups/postgres/2026-11-12T03-00-00Z/temporal_history.dump. infra/vps/backup/backup.sh
	 * names this folder too, as a shell script cannot read it from here, so the two change together.
	 */
	backups: {
		postgres: join("backups", "postgres"),
	},

	/** The blog's images, in the public bucket, a folder per post. */
	blog: {
		folder: "blog",
		/** The folder of images no post names yet: blog/media */
		media: "media",
		/** One image: blog/3f9a…/8c2e4d6f-….png */
		image: (post: string, name: string) => join("blog", post, name),
	},

	/**
	 * Users' photos, in the private bucket, a folder per user: photos/3f9a…/8c2e4d6f-….jpg. Web
	 * serves each at the same path to whoever may see it (app/photos).
	 */
	photo: (userId: UserId, name: string): string => join("photos", userId, name),
};

/**
 * Each type a user's photo may be, by its file's extension: JPG and PNG, the formats the
 * interview video's slate can draw (the engine's rsvg-convert reads no WebP).
 *   photos/3f9a…/8c2e….jpg → "image/jpeg"
 */
export const PHOTO_TYPE_BY_EXTENSION = { jpg: "image/jpeg", png: "image/png" } as const;

/** An extension a photo is kept under: "jpg" or "png". */
export type PhotoExtension = keyof typeof PHOTO_TYPE_BY_EXTENSION;

/** A type a photo may be: "image/jpeg" or "image/png". */
export type PhotoType = (typeof PHOTO_TYPE_BY_EXTENSION)[PhotoExtension];

/**
 * The extension a photo of this type is kept under, as web saves one; null for a type no photo
 * may be:
 *   "image/png" → "png";  "image/webp" → null
 */
export function photoExtension(type: string): PhotoExtension | null {
	const found = entries(PHOTO_TYPE_BY_EXTENSION).find(([, photoType]) => photoType === type);
	if (found === undefined) return null;
	const [extension] = found;
	return extension;
}

/**
 * The type of the photo at this key, by its extension, as the engine reads one back; null for a
 * key no photo is kept under:
 *   "photos/3f9a…/8c2e….jpg" → "image/jpeg";  "photos/3f9a…/8c2e….webp" → null
 */
export function photoType(key: string): PhotoType | null {
	const found = entries(PHOTO_TYPE_BY_EXTENSION).find(([extension]) =>
		key.endsWith(`.${extension}`),
	);
	if (found === undefined) return null;
	const [, type] = found;
	return type;
}

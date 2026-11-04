import type { ApplicationId, CvId, InterviewId, SessionId, UserId } from "@/ids";
import type { InterviewKind } from "@/interview";

/**
 * Where we keep every file, in our private bucket (`xhire`) and our public one (`xhire-assets`): the
 * one place a path is written, which every workspace reads, so a path is changed here and nowhere
 * else. Pure, so a workflow may name its keys.
 *
 * A change here only moves where new files go: what is already stored stays under its old key until
 * it is copied, so a path changed is a data migration too. test/storage.test.ts pins each path, so
 * none changes by accident.
 *
 *   storage.assessment.head("0b6f…")                 → applications/0b6f…/assessment/head.tar.gz
 *   storage.calls.folder("0b6f…", "screening")       → applications/0b6f…/interviews/screening
 *   storage.prompts.text("0b6f…", "github", "pick")  → prompts/0b6f…/github/pick.txt
 */

/** The folder of everything an application keeps of its own: its assessment's archive, its calls. */
const APPLICATIONS = "applications/";

/** The folder of what a model was sent, by whose it is: an application, or "agent". */
const PROMPTS = "prompts/";

/** The folder of interviews' plans. */
const PLANS = "interviews/";

/** The extension of a prompt's text. */
const TEXT_EXTENSION = ".txt";

/** The extension of a prompt's schema. */
const SCHEMA_EXTENSION = ".schema.json";

/** The extension of a whole request, as sent. */
const REQUEST_EXTENSION = ".request.json";

/** The extension of what a model answered. */
const ANSWER_EXTENSION = ".json";

/** A part of a prompt's key: letters, digits, ".", "_" and "-", as a GitHub repository's name is. */
const PROMPT_PART = /^[A-Za-z0-9._-]+$/u;

/** Parts that would climb the path. */
const RELATIVE = new Set([".", ".."]);

/** The file of a call that is written again as the call goes on: its last request, its transcript. */
export type CallRecord = "request" | "transcript" | "editor";

/**
 * A prompt's key, its text's extension swapped for another; one that is no prompt's key throws:
 *   ("prompts/0b6f…/cv.txt", ".schema.json") → prompts/0b6f…/cv.schema.json
 */
function swapPromptExtension(prompt: string, extension: string): string {
	if (!prompt.endsWith(TEXT_EXTENSION)) throw new Error(`Not a prompt's key: ${prompt}`);
	return `${prompt.slice(0, -TEXT_EXTENSION.length)}${extension}`;
}

/** Each kind of file we keep, and where it goes. */
export const storage = {
	/** An application's own folder, and the folder of them all, in the private bucket. */
	applications: {
		root: APPLICATIONS,
		folder: (applicationId: ApplicationId) => `${APPLICATIONS}${applicationId}/`,
	},

	/** A submission's archive, in its application's folder. */
	assessment: {
		/** applications/0b6f…/assessment/ */
		folder: (applicationId: ApplicationId) => `${APPLICATIONS}${applicationId}/assessment/`,
		/** The repository as submitted, every branch and tag: …/assessment/repo.bundle */
		bundle: (applicationId: ApplicationId) =>
			`${APPLICATIONS}${applicationId}/assessment/repo.bundle`,
		/** Its issues, as GitHub lists them: …/assessment/issues.json */
		issues: (applicationId: ApplicationId) =>
			`${APPLICATIONS}${applicationId}/assessment/issues.json`,
		/** Its pull requests, as GitHub lists them: …/assessment/pulls.json */
		pulls: (applicationId: ApplicationId) =>
			`${APPLICATIONS}${applicationId}/assessment/pulls.json`,
		/** Its default branch, for a call to download once: …/assessment/head.tar.gz */
		head: (applicationId: ApplicationId) =>
			`${APPLICATIONS}${applicationId}/assessment/head.tar.gz`,
	},

	/** An interview's calls, in its application's folder, each file named for its room's instance. */
	calls: {
		/** Every interview's calls: applications/0b6f…/interviews/ */
		root: (applicationId: ApplicationId) => `${APPLICATIONS}${applicationId}/interviews/`,
		/** One kind's calls, with no slash after: applications/0b6f…/interviews/screening */
		folder: (applicationId: ApplicationId, kind: InterviewKind) =>
			`${APPLICATIONS}${applicationId}/interviews/${kind}`,
		/** A call's record, by its room's sid: <folder>/transcript-RM_9kFi.json */
		record: ({ folder, record, room }: { folder: string; record: CallRecord; room: string }) =>
			`${folder}/${record}-${room}.json`,
		/** Both voices, mixed, as Egress names them, {utc} its own: <folder>/audio-{utc} */
		audio: (folder: string) => `${folder}/audio-{utc}`,
		/** The candidate's camera, as Egress names it: <folder>/camera-TR_1-{utc} */
		camera: (folder: string, track: string) => `${folder}/camera-${track}-{utc}`,
	},

	/** Interviews' plans, in the private bucket. */
	plans: {
		/** Every plan of an application: interviews/0b6f…/ */
		root: (applicationId: ApplicationId) => `${PLANS}${applicationId}/`,
		/** One interview's: interviews/0b6f…/7c1e…/ */
		folder: (applicationId: ApplicationId, interviewId: InterviewId) =>
			`${PLANS}${applicationId}/${interviewId}/`,
		/** Its plan: interviews/0b6f…/7c1e…/plan.json */
		plan: (applicationId: ApplicationId, interviewId: InterviewId) =>
			`${PLANS}${applicationId}/${interviewId}/plan.json`,
	},

	/** What each model was sent, kept before it is sent, in the private bucket. */
	prompts: {
		/** Everything of one owner's: prompts/0b6f…/ */
		folder: (owner: string) => `${PROMPTS}${owner}/`,
		/** Every interview's of an application: prompts/0b6f…/interviews/ */
		interviews: (applicationId: ApplicationId) => `${PROMPTS}${applicationId}/interviews/`,
		/** One interview's: prompts/0b6f…/interviews/7c1e…/ */
		interview: (applicationId: ApplicationId, interviewId: InterviewId) =>
			`${PROMPTS}${applicationId}/interviews/${interviewId}/`,
		/** What evaluating a submission kept, with no slash after, as a name's start: prompts/0b6f…/assessment */
		assessment: (applicationId: ApplicationId) => `${PROMPTS}${applicationId}/assessment`,
		/** One session of the recruiter's agent: prompts/agent/8e76…/ */
		agent: (sessionId: SessionId) => `${PROMPTS}agent/${sessionId}/`,
		/**
		 * The text a model read, from whose it is and what it read; a bad part throws:
		 *   ("0b6f…", "github", "repositories", "ledger") → prompts/0b6f…/github/repositories/ledger.txt
		 *   ("agent", "8e76…", "turn-12")                 → prompts/agent/8e76…/turn-12.txt
		 */
		text: (owner: string, ...parts: [string, ...string[]]) => {
			for (const part of [owner, ...parts])
				if (!PROMPT_PART.test(part) || RELATIVE.has(part))
					throw new Error(`A prompt's key takes no part ${JSON.stringify(part)}`);
			return `${PROMPTS}${owner}/${parts.join("/")}${TEXT_EXTENSION}`;
		},
		/** The schema of the request whose text is under `prompt`: prompts/0b6f…/cv.schema.json */
		schema: (prompt: string) => swapPromptExtension(prompt, SCHEMA_EXTENSION),
		/** The whole request whose text is under `prompt`: prompts/0b6f…/cv.request.json */
		request: (prompt: string) => swapPromptExtension(prompt, REQUEST_EXTENSION),
		/** One attempt's whole request: { prompt: …/plan.txt, attempt: 2 } → …/plan-attempt-2.request.json */
		attempt: ({ prompt, attempt }: { prompt: string; attempt: number }) =>
			swapPromptExtension(prompt, `-attempt-${attempt}${REQUEST_EXTENSION}`),
		/** What the model answered to it: prompts/0b6f…/cv.json */
		answer: (prompt: string) => swapPromptExtension(prompt, ANSWER_EXTENSION),
	},

	/** A candidate's CV, in the private bucket: cvs/user_2Z…/3f9a….pdf */
	cvs: {
		file: (userId: UserId, id: CvId) => `cvs/${userId}/${id}.pdf`,
	},

	/** Our library of questions, in the private bucket, a folder per provider. */
	questions: {
		/** LeetCode's: questions/leetcode */
		leetcode: "questions/leetcode",
		/** All of LeetCode's in one archive, beside that folder: questions/leetcode.tar.gz */
		archive: "questions/leetcode.tar.gz",
		/** One of a question's files, its images among them: questions/leetcode/two-sum/e16f.png */
		file: (source: string, sourceId: string, file: string) =>
			`questions/${source}/${sourceId}/${file}`,
	},

	/** Our library of curated assessments, in the private bucket. */
	assessments: {
		/** One folder each, by slug: assessments/curated */
		curated: "assessments/curated",
		/** All of them in one archive, beside that folder: assessments/curated.tar.gz */
		archive: "assessments/curated.tar.gz",
	},

	/** Temporal's large payloads, in the private bucket: temporal/payloads/4c1d… */
	temporal: {
		payload: (id: string) => `temporal/payloads/${id}`,
	},

	/** The blog's images, in the public bucket, a folder per post. */
	blog: {
		folder: "blog/",
		/** The folder of images no post names yet: blog/media/ */
		media: "media",
		/** One image: blog/3f9a…/8c2e4d6f-….png */
		image: (post: string, name: string) => `blog/${post}/${name}`,
	},
};

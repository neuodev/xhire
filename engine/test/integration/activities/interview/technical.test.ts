import { readFile } from "node:fs/promises";
import path from "node:path";
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { streamedAnswer } from "@test/claude";
import { mockClef } from "@test/clef";
import { application, memoryDb } from "@test/db";
import { bundled, cleanUp, folder, git, repository } from "@test/git";
import { BATCH_ID } from "@test/ids";
import { buildPlan, FILES, LIMITER } from "@test/technical";
import {
	type ApplicationId,
	ApplicationIdSchema,
	type InterviewId,
	InterviewIdSchema,
	type InterviewQuestionId,
	newApplicationId,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { type Applicant, loadApplication } from "@/activities/application";
import { storePlan, storePlanPrompt } from "@/activities/interview";
import {
	askForTechnicalPlan,
	collectTechnicalPlan,
	judgeTechnical,
	readTechnicalEvidence,
	readTechnicalPlanSources,
	type TechnicalPlanSources,
} from "@/activities/interview/technical";
import { PLAN_FORMAT } from "@/interview/technical/request";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** The request for an application's technical plan, as the workflow names its files. */
const PLAN = storage.applications.interviews.technical.prompts.plan;

/** The application the plan is for. */
const PLANNED = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** Where the plan's text, and its first request, are kept. */
const PROMPT = PLAN.prompt(PLANNED);
const REQUEST = PLAN.attempt(PLANNED, 1);

/** What the stand-in API bills for each answer. */
const USAGE = {
	input_tokens: 9_000,
	output_tokens: 3_000,
	cache_creation_input_tokens: 1_500,
	cache_read_input_tokens: 0,
};

/** The tokens of USAGE, as the engine counts them. */
const TOKENS = {
	inputTokens: 9_000,
	outputTokens: 3_000,
	cacheWriteTokens: 1_500,
	cacheReadTokens: 0,
};

/** Sonnet's answer, writing `answer` as the plan. */
function buildMessage(answer: object) {
	return {
		id: "msg_1",
		type: "message",
		role: "assistant",
		model: "claude-sonnet-5-5",
		content: [{ type: "text", text: JSON.stringify(answer) }],
		stop_reason: "end_turn",
		stop_sequence: null,
		stop_details: null,
		usage: USAGE,
	};
}

/** Stands in for the Anthropic API: the Messages API answers with `answer`, and a batch ended with it. */
function serveClaude(answer: object): void {
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const { pathname } = new URL(String(input));
		if (pathname === "/v1/messages")
			return streamedAnswer({
				content: [{ type: "text", text: JSON.stringify(answer) }],
				stop_reason: "end_turn",
				usage: USAGE,
			});
		if (pathname === "/v1/messages/batches/msgbatch_1")
			return Response.json({
				id: "msgbatch_1",
				type: "message_batch",
				processing_status: "ended",
				results_url: "https://api.anthropic.com/v1/messages/batches/msgbatch_1/results",
			});
		if (pathname === "/v1/messages/batches/msgbatch_1/results")
			return new Response(
				JSON.stringify({
					custom_id: INTERVIEW,
					result: { type: "succeeded", message: buildMessage(answer) },
				}),
			);
		throw new Error(`Unexpected request to ${pathname}`);
	});
}

/** An application with its assessment assigned, and read as the workflow reads it. */
async function loadAssignedApplicant() {
	const applicationId = await application({ linkedin: "galal", locale: "en" });
	await models.assessments.submissions.assign({ applicationId, assignedAt: 1 });
	return loadApplication(applicationId);
}

/** Runs readTechnicalPlanSources as Temporal runs an activity, with its context. */
function runReadSources(applicant: Applicant): Promise<TechnicalPlanSources | null> {
	return new MockActivityEnvironment().run(readTechnicalPlanSources, applicant);
}

beforeAll(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
});

beforeEach(() => {
	memoryDb();
});

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanUp();
});

afterAll(() => {
	vi.unstubAllEnvs();
});

describe("readTechnicalPlanSources", () => {
	it("gives the job, the assessment's instructions and the repository, and the files read", async () => {
		const applicant = await loadAssignedApplicant();
		const bundle = await bundled([
			{ message: "feat: limit requests", files: { "src/limiter.ts": LIMITER } },
		]);
		put(storage.applications.assessment.bundle(applicant.applicationId), bundle);

		const sources = await runReadSources(applicant);

		expect(sources?.files).toEqual(FILES);
		expect(sources?.message).toContain("Senior Backend Engineer");
		expect(sources?.message).toContain("Limit each client to 10 requests a second.");
		expect(sources?.message).toContain("export function refill(bucket, now) {");
	});

	it("gives null when the archive holds no repository", async () => {
		expect(await runReadSources(await loadAssignedApplicant())).toBeNull();
	});

	it("fails without retry for an application with no assessment assigned", async () => {
		const applicant = await loadApplication(await application({ linkedin: "galal" }));

		await expect(runReadSources(applicant)).rejects.toMatchObject({
			type: "AssessmentNotAssigned",
			nonRetryable: true,
		});
	});
});

describe("storePlanPrompt, for the technical interview", () => {
	it("keeps the text Sonnet reads under the key the workflow names, and its schema next to it", async () => {
		await storePlanPrompt({
			kind: "technical",
			prompt: PROMPT,
			schema: PLAN.schema(PLANNED),
			text: "# Job",
		});

		expect(text(PROMPT)).toBe("# Job");
		const schema = text(PLAN.schema(PLANNED));
		if (schema === null) throw new Error("The schema was not kept");
		expect(JSON.parse(schema)).toEqual(PLAN_FORMAT.schema);
	});
});

describe("askForTechnicalPlan", () => {
	/**
	 * Asks Sonnet from these arguments, as the workflow's first attempt does, run as Temporal runs an
	 * activity, where it heartbeats as Sonnet's answer streams.
	 */
	const askForFirstPlan = (): ReturnType<typeof askForTechnicalPlan> =>
		new MockActivityEnvironment().run(askForTechnicalPlan, {
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
			files: FILES,
		});

	it("keeps the whole request, and reads and reviews the answer against the files", async () => {
		serveClaude(buildPlan());

		const asked = await askForFirstPlan();

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: buildPlan(), failed: [], tokens: TOKENS },
		});
		const kept = text(REQUEST);
		if (kept === null) throw new Error("The request was not kept");
		expect(JSON.parse(kept)).toMatchObject({ model: "claude-sonnet-5-5" });
	});

	it("names the rule a plan breaks by showing lines it did not read", async () => {
		const question = {
			groundedIn: "A file it invented.",
			anchor: "src/gone.ts:1-3",
			firstLine: "export function refill(bucket, now) {",
			truth: "Nothing.",
			question: "What does this do?",
			followUps: ["Why?"],
			listenFor: ["Anything."],
			minutes: 4,
			priority: "must",
		};
		serveClaude({
			...buildPlan(),
			sections: { ...buildPlan().sections, "weak-spots": { questions: [question] } },
		});

		const asked = await askForFirstPlan();

		expect(asked.kind).toBe("answered");
		if (asked.kind !== "answered") throw new Error("Sonnet should have answered");
		const reasons = asked.checked.failed.map(({ rationale }) => rationale);
		expect(reasons.join()).toContain("src/gone.ts");
	});
});

describe("collectTechnicalPlan", () => {
	it("reads and reviews the batched answer against the files", async () => {
		serveClaude(buildPlan());

		const checked = await collectTechnicalPlan({ batchId: "msgbatch_1", files: FILES });

		expect(checked).toEqual({ answer: buildPlan(), failed: [], tokens: TOKENS });
	});
});

describe("storePlan, for the technical interview", () => {
	it("keeps the plan under the key the workflow names", async () => {
		const application = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
		const key = storage.applications.interviews.technical.plan(application);
		const plan = {
			version: 1,
			model: "claude-sonnet-5-5",
			prompt: PROMPT,
			createdAt: 1,
			plan: buildPlan(),
		};

		await storePlan({ key, plan });

		const kept = text(key);
		if (kept === null) throw new Error("The plan was not kept");
		expect(JSON.parse(kept)).toEqual(plan);
	});
});

/** When the candidate was invited, in ms since the epoch. */
const INVITED_AT = 1_000;

/** When the invitation runs out, in ms since the epoch. */
const EXPIRES_AT = 900_000;

/** The handover, done, as the agent's history archives it. */
const HANDOVER = [
	{ type: "function_call", name: "end-assessment-review", callId: "c1", arguments: "{}" },
	{
		type: "function_call_output",
		name: "end-assessment-review",
		callId: "c1",
		output: '{"ended":true}',
		isError: false,
	},
];

/** A turn of `role`, saying `text`, as the agent's history archives it. */
function said(role: "user" | "assistant", text: string) {
	return { type: "message", role, content: [text] };
}

/**
 * A technical interview of a new application with its assessment assigned: one review question on the
 * limiter's first lines, or on none with `shows` false; no file of it in the bucket.
 */
async function inviteToTechnical({ shows = true }: { shows?: boolean } = {}) {
	const applicationId = await application({ linkedin: null });
	await models.assessments.submissions.assign({ applicationId, assignedAt: 1 });
	const interviewId = newInterviewId();
	const questionId = newInterviewQuestionId();
	await models.interviews.invite({
		id: interviewId,
		applicationId,
		kind: "technical",
		plan: storage.applications.interviews.technical.plan(applicationId),
		invitedAt: INVITED_AT,
		expiresAt: EXPIRES_AT,
		sections: [
			{
				id: newSectionId(),
				name: "code-reading",
				position: 0,
				questions: [
					{
						id: questionId,
						position: 0,
						question: "What happens to the tokens after an hour?",
						priority: "must",
						minutes: 3,
						followUps: [],
						listenFor: ["Sees that nothing caps them."],
						code: shows ? { path: "src/limiter.ts", from: 1, to: 3 } : null,
						truth: "Tokens grow with no cap.",
					},
				],
			},
		],
	});
	return { applicationId, interviewId, questionId };
}

/** Has the call ask the review's question and finish it, done. */
async function answer({
	interviewId,
	questionId,
}: {
	interviewId: InterviewId;
	questionId: InterviewQuestionId;
}) {
	await models.interviews.startQuestion({ interviewId, questionId, startedAt: INVITED_AT });
	await models.interviews.finishQuestion({
		interviewId,
		questionId,
		status: "done",
		endedAt: INVITED_AT,
		recap: "Saw no cap.",
		heard: [],
	});
}

/** Keeps a session of the interview, opened at `openedAt`, and its transcript when it has items. */
async function holdCall({
	applicationId,
	interviewId,
	room,
	openedAt,
	items,
}: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
	room: string;
	openedAt: number;
	items: object[] | null;
}) {
	await models.interviews.saveSession({
		roomSid: room,
		interviewId,
		openedAt,
		seenAt: openedAt + 1,
		closeReason: null,
	});
	if (items === null) return;
	put(
		storage.applications.interviews.technical.calls.record(applicationId, "transcript", room),
		new TextEncoder().encode(JSON.stringify({ items })),
	);
}

/** Packs a repository holding the limiter as the call showed it, as `git archive` does for head.tar.gz. */
async function packHead(applicationId: ApplicationId) {
	const source = await repository([
		{ message: "feat: limit", files: { "src/limiter.ts": LIMITER } },
	]);
	const file = path.join(await folder(), "head.tar.gz");
	await git(source, ["archive", "--format=tar.gz", "-o", file, "HEAD"]);
	put(storage.applications.assessment.head(applicationId), await readFile(file));
}

describe("readTechnicalEvidence", () => {
	it("splits the calls at the handover, and counts a call that left no transcript", async () => {
		const seeded = await inviteToTechnical();
		await answer(seeded);
		await holdCall({
			...seeded,
			room: "RM_first",
			openedAt: 100,
			items: [said("assistant", "Why no cap?")],
		});
		await holdCall({ ...seeded, room: "RM_gone", openedAt: 200, items: null });
		await holdCall({
			...seeded,
			room: "RM_third",
			openedAt: 300,
			items: [said("user", "It grows."), ...HANDOVER, said("user", "Two loops first.")],
		});

		const read = await readTechnicalEvidence(seeded.applicationId);

		expect(read.interviewId).toBe(seeded.interviewId);
		expect(read.evidence.calls).toEqual({
			review: [["Interviewer: Why no cap?"], ["Candidate: It grows."]],
			coding: [["Candidate: Two loops first."]],
		});
		expect(read.evidence.handover).toBe(true);
		expect(read.evidence.transcripts).toEqual({ read: 2, lost: 1 });
	});

	it("keeps a call with no handover as the review, as it left before the coding question", async () => {
		const seeded = await inviteToTechnical();
		await holdCall({
			...seeded,
			room: "RM_alone",
			openedAt: 100,
			items: [said("user", "A hash map.")],
		});

		const read = await readTechnicalEvidence(seeded.applicationId);

		expect(read.evidence.calls).toEqual({ review: [["Candidate: A hash map."]], coding: [] });
		expect(read.evidence.handover).toBe(false);
	});

	it("reads the files the questions show from the repository the call showed", async () => {
		const seeded = await inviteToTechnical();
		await packHead(seeded.applicationId);

		const read = await readTechnicalEvidence(seeded.applicationId);

		expect(read.evidence.files).toEqual({ "src/limiter.ts": LIMITER });
	});

	it("reads no file with the repository gone, or no question showing code", async () => {
		const gone = await inviteToTechnical();
		const unshown = await inviteToTechnical({ shows: false });
		await packHead(unshown.applicationId);

		const [withoutHead, withoutCode] = await Promise.all([
			readTechnicalEvidence(gone.applicationId),
			readTechnicalEvidence(unshown.applicationId),
		]);

		expect(withoutHead.evidence.files).toEqual({});
		expect(withoutCode.evidence.files).toEqual({});
	});

	it("reads the plan, the notes, the instructions, the coding question and the solutions from D1", async () => {
		const seeded = await inviteToTechnical();
		await models.interviews.addNote({
			id: newNoteId(),
			interviewId: seeded.interviewId,
			questionId: null,
			text: "Went quiet on the cap.",
			createdAt: 1,
		});
		await models.interviews.saveSolution({
			interviewId: seeded.interviewId,
			approach: "naive",
			language: "python",
			code: "def best(nums): ...",
			time: "O(n^2)",
			space: "O(1)",
			status: "working",
			notes: null,
			savedAt: 1,
		});

		const read = await readTechnicalEvidence(seeded.applicationId);

		expect(read.evidence.sections.at(0)?.questions.at(0)?.truth).toBe("Tokens grow with no cap.");
		expect(read.evidence.notes).toEqual(["Went quiet on the cap."]);
		expect(read.evidence.instructions).toEqual(expect.any(String));
		expect(read.evidence.question?.statement).toContain("largest sum of a subarray");
		expect(read.evidence.solutions.map((solution) => solution.approach)).toEqual(["naive"]);
	});

	it("reads no instructions for an application with no assessment assigned", async () => {
		const applicationId = await application({ linkedin: null });
		const interviewId = newInterviewId();
		await models.interviews.invite({
			id: interviewId,
			applicationId,
			kind: "technical",
			plan: storage.applications.interviews.technical.plan(applicationId),
			invitedAt: INVITED_AT,
			expiresAt: EXPIRES_AT,
			sections: [],
		});

		const read = await readTechnicalEvidence(applicationId);

		expect(read.evidence.instructions).toBeNull();
	});

	it("fails without retry for an application with no technical interview", async () => {
		const applicationId = await application({ linkedin: null });

		await expect(readTechnicalEvidence(applicationId)).rejects.toMatchObject({
			type: "InterviewNotFound",
			nonRetryable: true,
		});
	});

	it("fails without retry for an application that does not exist", async () => {
		await expect(readTechnicalEvidence(newApplicationId())).rejects.toMatchObject({
			type: "ApplicationNotFound",
			nonRetryable: true,
		});
	});
});

describe("judgeTechnical", () => {
	beforeEach(() => {
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	});

	it("asks Clef about each half in its own request, keeping what each is sent first", async () => {
		const seeded = await inviteToTechnical();
		await answer(seeded);
		await holdCall({
			...seeded,
			room: "RM_call",
			openedAt: 100,
			items: [said("user", "It grows."), ...HANDOVER, said("user", "Two loops first.")],
		});
		const read = await readTechnicalEvidence(seeded.applicationId);
		const requests = mockClef();

		const judgement = await judgeTechnical({
			applicationId: seeded.applicationId,
			evidence: read.evidence,
		});

		const folder = `applications/${seeded.applicationId}/interviews/technical/prompts/evaluation`;
		expect(judgement.review.prompt).toBe(`${folder}/review/prompt.txt`);
		expect(judgement.coding.prompt).toBe(`${folder}/coding/prompt.txt`);
		expect(text(`${folder}/review/prompt.txt`)).toContain("Candidate: It grows.");
		expect(text(`${folder}/coding/prompt.txt`)).toContain("Candidate: Two loops first.");
		expect(text(`${folder}/review/questions.json`)).not.toBeNull();
		expect(requests.map((request) => Object.keys(request.questions).at(0)).sort()).toEqual([
			"correctness",
			"understanding",
		]);
		expect(judgement.review.answers).toHaveProperty("understanding");
		expect(judgement.coding.answers).toHaveProperty("efficiency");
		expect(judgement.coding.request?.model).toBe("clef");
	});

	it("asks nothing about a half that cannot be judged", async () => {
		const seeded = await inviteToTechnical();
		await holdCall({
			...seeded,
			room: "RM_call",
			openedAt: 100,
			items: [said("assistant", "Here is the question.")],
		});
		const read = await readTechnicalEvidence(seeded.applicationId);
		const requests = mockClef();

		const judgement = await judgeTechnical({
			applicationId: seeded.applicationId,
			evidence: read.evidence,
		});

		expect(requests).toEqual([]);
		expect(judgement).toEqual({
			review: { answers: {}, prompt: null, request: null },
			coding: { answers: {}, prompt: null, request: null },
		});
	});
});

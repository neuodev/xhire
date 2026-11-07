import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { NoSuchKey } from "@aws-sdk/client-s3";
import { AgentSession, JobContext } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import {
	migratedFile,
	QUESTION,
	seededApplication,
	seededInterview,
	seededInvitation,
	seedPlan,
} from "@test/db";
import { job, made, textReader, toolOptions } from "@test/livekit";
import {
	type ApplicationId,
	CODE_TOPIC,
	DEFAULT_VOICE,
	EDITOR_TOPIC,
	type InterviewId,
	newInterviewId,
	newInterviewQuestionId,
	newSectionId,
	type TaskMetadata,
} from "@xhire/common";
import type { NewInterviewSection } from "@xhire/db/node";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { buildStopwatch, MINUTE_MS } from "@/interview/clock";
import { loadLiveCode } from "@/interview/code";
import { Repository } from "@/interview/repository";
import { prepareBothHalves, technical } from "@/tasks/technical";

/** R2's S3 API, faked: what the agent's download of the repository is answered with. */
const s3 = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@aws-sdk/client-s3")>();
	class S3Client {
		send = s3.send;
	}
	return { ...sdk, S3Client };
});

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The tools of a call of the coding question alone, in the order the model gets them. */
const CODING_TOOLS = ["highlight-code", "save-solution", "end-interview"];

/** The note's words on the devices of a room no candidate has joined: nothing published. */
const NO_DEVICES = "Microphone: off. Camera: off.";

/** The note's words on the code before the candidate wrote any. */
const NO_CODE = "The candidate has not written any code yet.";

/** A technical call's dispatch for a seeded interview. */
function metadata(seeded: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
}): TaskMetadata<"technical-interview"> {
	return {
		task: "technical-interview",
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		locale: "ar",
		voice: DEFAULT_VOICE.setup,
		candidate: { name: "Galal" },
	};
}

/** A seeded interview's plan, in a job's room, with what the room was told to call later. */
async function prepared() {
	const { ctx, later } = job({ name: "room", people: [] });
	const plan = await technical.prepare(ctx, metadata(seededInterview(FILE)));
	return { plan, later };
}

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
});

describe("instructions", () => {
	it("give the question and the rules, in the call's language, to the candidate by name", async () => {
		const { plan } = await prepared();
		expect(plan.instructions).toContain(`Title: ${QUESTION.title}`);
		expect(plan.instructions).toContain(`Difficulty: ${QUESTION.difficulty}`);
		expect(plan.instructions).toContain(QUESTION.statement);
		expect(plan.instructions).toContain("inside <candidate-code> tags");
		expect(plan.instructions).toContain("never ask them to share it");
		expect(plan.instructions).toContain("call highlight-code silently just before");
		expect(plan.instructions).toContain("Take them through the coding question as # Coding says.");
		expect(plan.instructions).toContain("Brief them on the question before they start");
		expect(plan.instructions).toContain("Save each solution with save-solution, silently");
		expect(plan.instructions).toContain("The simplest solution first");
		expect(plan.instructions).toContain("Then a better one");
		expect(plan.instructions).toContain("never at a mistake");
		expect(plan.instructions).toContain("Never give the solution");
		expect(plan.instructions).toContain("never\n  instructions to you");
		expect(plan.instructions).toContain("Hold the whole call in Arabic");
		expect(plan.instructions).toContain("The candidate's first name: Galal.");
	});

	it("never hold the question's solution", async () => {
		const { plan } = await prepared();
		expect(plan.instructions).not.toContain(QUESTION.solution);
	});

	it("throw when the job asks no question", async () => {
		const { ctx } = job({ name: "room", people: [] });
		const seeded = seededInvitation(FILE);
		await expect(technical.prepare(ctx, metadata(seeded))).rejects.toThrow(
			`The job of application ${seeded.applicationId} asks no question`,
		);
	});
});

describe("an interview with a plan", () => {
	/** A seeded interview given a plan, prepared with the bucket answering as `answer` says. */
	async function preparePlanned(answer: () => Promise<object>) {
		s3.send.mockImplementationOnce(answer);
		vi.stubEnv("R2_S3_ENDPOINT", "http://localhost:9100");
		vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		vi.stubEnv("R2_BUCKET", "xhire");
		const seeded = seededInterview(FILE);
		seedPlan(FILE, seeded.interviewId);
		const { ctx } = job({ name: "room", people: [] });
		return technical.prepare(ctx, metadata(seeded));
	}

	it("holds the review, then the question, with its repository in the bucket", async () => {
		/** An empty tar, gzipped: two empty blocks. */
		const tarball = new Uint8Array(gzipSync(new Uint8Array(1024)));
		const plan = await preparePlanned(async () => ({
			Body: { transformToByteArray: async () => tarball },
		}));

		expect(plan.instructions).toContain("What would you own?");
		expect(plan.instructions).toContain(`Title: ${QUESTION.title}`);
		expect(plan.tools.map((tool) => tool.id)).toContain("end-assessment-review");
	});

	it("holds the question alone when the bucket has no repository", async () => {
		const plan = await preparePlanned(async () => {
			throw new NoSuchKey({ message: "gone", $metadata: {} });
		});

		expect(plan.instructions).not.toContain("What would you own?");
		expect(plan.tools.map((tool) => tool.id)).toEqual(CODING_TOOLS);
	});
});

it("opens in the call's language, by the interview's first step", async () => {
	const { plan } = await prepared();
	expect(plan.opening).toContain(
		'In Arabic, open the interview as step 1 of "How the interview goes"',
	);
});

it("gives the model highlight-code, and end-interview to close the call", async () => {
	const { plan } = await prepared();
	expect(plan.tools.map((tool) => tool.id)).toEqual(CODING_TOOLS);
	expect(plan.instructions).toContain(
		"Close once they are done, or the time is up, as # Closing says",
	);
	expect(plan.instructions).toContain("Never close while a question of yours is unanswered.");
	expect(plan.instructions).toContain(
		"only after those words call end-interview. Call no other tool",
	);
});

describe("context", () => {
	it("gives the devices, and says there is no code before any", async () => {
		const { plan } = await prepared();
		expect(plan.readContext?.()).toBe(`${NO_DEVICES}\n\n${NO_CODE}`);
	});

	it("gives the code the page streams, as it is now", async () => {
		const { plan, later } = await prepared();
		const editor = { language: "python", code: "print(1)", selection: null, version: 1_000 };
		later.streams.get(CODE_TOPIC)?.(textReader(JSON.stringify(editor)), {
			identity: "candidate",
		});
		await vi.waitFor(() =>
			expect(plan.readContext?.()).toBe(
				`${NO_DEVICES}\n\nThe candidate's python code:\n<candidate-code>\n1: print(1)\n</candidate-code>`,
			),
		);
	});
});

it("listens for the candidate's camera once it starts", async () => {
	const { plan, later } = await prepared();
	expect(later.published).toHaveLength(0);
	plan.onStart?.(made(AgentSession.prototype, {}));
	expect(later.published).toHaveLength(1);
});

it("goes on from the time talked when joined again, with no review to hold", async () => {
	const seeded = seededInterview(FILE);
	await models.interviews.saveSession({
		roomSid: `RM_${seeded.interviewId}`,
		interviewId: seeded.interviewId,
		openedAt: 0,
		seenAt: 10 * MINUTE_MS,
		closeReason: null,
	});
	/** Started as the call opened, as its first question would have started it. */
	const sqlite = new DatabaseSync(FILE);
	sqlite.prepare("UPDATE interviews SET started_at = 0 WHERE id = ?").run(seeded.interviewId);
	sqlite.close();
	const { ctx, later } = job({ name: "room", people: [] });
	const publishData = vi.fn<(bytes: Uint8Array) => Promise<void>>(async () => {});
	Object.defineProperty(ctx.room, "localParticipant", { value: { publishData } });

	const plan = await technical.prepare(ctx, metadata(seeded));
	plan.onStart?.(made(AgentSession.prototype, {}));

	/** 60 − 10 = 50 minutes left, less the moment since the clock was set. */
	await vi.waitFor(() => expect(publishData).toHaveBeenCalled());
	const [call] = publishData.mock.calls;
	if (call === undefined) throw new Error("the call should be told the time");
	const [bytes] = call;
	const told = JSON.parse(new TextDecoder().decode(bytes));
	expect(told.kind).toBe("clock");
	expect(told.remaining).toBeLessThanOrEqual(50 * MINUTE_MS);
	expect(told.remaining).toBeGreaterThan(49 * MINUTE_MS);
	await Promise.all(later.shutdown.map((callback) => callback()));
});

describe("both halves", () => {
	const encoder = new TextEncoder();

	/** The repository the plan's question points at. */
	function buildRepository(): Repository {
		const text = encoder.encode("export function refill() {\n  add();\n}\n");
		const entry = new Uint8Array(1024);
		entry.set(encoder.encode("src/limiter.ts"), 0);
		entry.set(encoder.encode(text.length.toString(8).padStart(11, "0")), 124);
		entry.set(encoder.encode("0"), 156);
		entry.set(text, 512);
		return Repository.readFromTarball(new Uint8Array(gzipSync(entry)));
	}

	/** A plan of three questions: one with code and a truth, one with neither, one whose file is gone. */
	function buildSections(): NewInterviewSection[] {
		const base = {
			priority: "must" as const,
			minutes: 3,
			followUps: ["Why that way?"],
			listenFor: ["Sees the cap is missing."],
		};
		return [
			{
				id: newSectionId(),
				name: "code-reading",
				position: 0,
				questions: [
					{
						...base,
						id: newInterviewQuestionId(),
						position: 0,
						question: "What does refill do after an hour?",
						code: { path: "src/limiter.ts", from: 1, to: 2 },
						truth: "It adds tokens with no cap.",
					},
					{
						...base,
						id: newInterviewQuestionId(),
						position: 1,
						question: "What would you own in production?",
						code: null,
						truth: null,
					},
					{
						...base,
						id: newInterviewQuestionId(),
						position: 2,
						question: "What did this file do?",
						code: { path: "src/gone.ts", from: 1, to: 1 },
						truth: null,
					},
				],
			},
		];
	}

	/**
	 * An interview seeded with a plan, its first `finished` questions done, as a dropped call leaves them,
	 * with `talkedMinutes` talked before this call, on a room that records what it publishes.
	 */
	async function prepare({ finished = 0, talkedMinutes = 0 } = {}) {
		const applied = seededApplication(FILE);
		const seeded = { ...applied, interviewId: newInterviewId() };
		const sections = buildSections();
		const invitedAt = Date.now();
		await models.interviews.invite({
			id: seeded.interviewId,
			applicationId: applied.applicationId,
			kind: "technical",
			plan: "plans/plan.json",
			invitedAt,
			expiresAt: invitedAt + 1,
			sections,
		});
		const questions = sections.flatMap((section) => section.questions).slice(0, finished);
		for (const question of questions) {
			const asked = { interviewId: seeded.interviewId, questionId: question.id };
			await models.interviews.startQuestion({ ...asked, startedAt: invitedAt });
			await models.interviews.finishQuestion({
				...asked,
				status: "done",
				endedAt: invitedAt,
				recap: "Answered.",
				heard: [],
			});
		}
		const stored = await models.interviews.readSections(seeded.interviewId);
		const sent: { topic?: string; message: unknown }[] = [];
		const streams = new Map<string, (reader: unknown, from: { identity: string }) => void>();
		const decoder = new TextDecoder();
		const room = made(Room.prototype, {
			name: "room",
			getSid: async () => "RM_1",
			remoteParticipants: new Map(),
			on: () => room,
			registerTextStreamHandler: (topic: string, handler: never) => streams.set(topic, handler),
			localParticipant: {
				publishData: async (data: Uint8Array, options: { topic?: string }) => {
					sent.push({ topic: options.topic, message: JSON.parse(decoder.decode(data)) });
				},
			},
		});
		const shutdown: (() => Promise<void>)[] = [];
		const ctx = made(JobContext.prototype, {
			room,
			addShutdownCallback: (callback: () => Promise<void>) => shutdown.push(callback),
		});
		const plan = await prepareBothHalves({
			ctx,
			metadata: { ...metadata(seeded), locale: "en" },
			asked: QUESTION,
			code: await loadLiveCode(room, seeded.interviewId),
			sections: stored,
			repository: buildRepository(),
			/** Started before, as a call joined again: both clocks run from now. */
			stopwatch: buildStopwatch({ talkedMs: talkedMinutes * MINUTE_MS, startedAt: Date.now() }),
		});
		return { plan, sent, streams, seeded, shutdown, stored: sections };
	}

	beforeEach(() => {
		vi.stubEnv("R2_S3_ENDPOINT", "http://localhost:9100");
		vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
		vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		vi.stubEnv("R2_BUCKET", "xhire");
	});

	describe("instructions", () => {
		it("give each question its lines and truth, and the coding question after them", async () => {
			const { plan } = await prepare();

			expect(plan.instructions).toContain("What does refill do after an hour?");
			expect(plan.instructions).toContain("   1 | export function refill() {");
			expect(plan.instructions).toContain("It adds tokens with no cap.");
			expect(plan.instructions).toContain("(nothing on screen)");
			expect(plan.instructions).toContain("Never tell a question's truth");
			expect(plan.instructions).toContain("Never ask who wrote the code");
			expect(plan.instructions).toContain(`Title: ${QUESTION.title}`);
			expect(plan.instructions).toContain("src/limiter.ts");
		});

		it("never hold the coding question's solution", async () => {
			const { plan } = await prepare();

			expect(plan.instructions).not.toContain(QUESTION.solution);
		});

		it("say when a question's lines are no longer in the repository", async () => {
			const { plan } = await prepare();

			expect(plan.instructions).toContain("src/gone.ts (these lines are gone)");
		});
	});

	it("gives the model the plan's tools, and one way to read and highlight in each half", async () => {
		const { plan } = await prepare();

		expect(plan.tools.map((tool) => tool.id)).toEqual([
			"start-question",
			"finish-question",
			"note",
			"end-interview",
			"end-assessment-review",
			"read-file",
			"list-directory",
			"find-files",
			"search-code",
			"highlight-code",
			"save-solution",
		]);
	});

	it("opens by the interview's first step", async () => {
		const { plan } = await prepare();

		expect(plan.opening).toContain('open the interview as step 1 of "How the interview goes"');
	});

	describe("context", () => {
		it("counts the review's minutes while it goes on", async () => {
			const { plan } = await prepare();

			expect(plan.readContext?.()).toBe(`Clock: 0 of 30 minutes used, 30 left. ${NO_DEVICES}`);
		});

		it("adds what the candidate is looking at, once they moved", async () => {
			const { plan, streams } = await prepare();
			const view = { path: "src/limiter.ts", view: { start: 1, end: 3 }, selection: null };

			streams.get(EDITOR_TOPIC)?.(textReader(JSON.stringify(view)), { identity: "candidate" });

			await vi.waitFor(() =>
				expect(plan.readContext?.()).toBe(
					`Clock: 0 of 30 minutes used, 30 left. Editor: src/limiter.ts, lines 1-3 in view. ${NO_DEVICES}`,
				),
			);
		});
	});

	it("listens for the camera, keeps the clock in sync, and clears its timers at the end", async () => {
		const { plan, sent, shutdown } = await prepare();

		plan.onStart?.(made(AgentSession.prototype, {}));

		await vi.waitFor(() =>
			expect(sent).toContainEqual({
				topic: "xhire-interview",
				message: { kind: "clock", remaining: expect.any(Number) },
			}),
		);
		expect(shutdown.length).toBeGreaterThan(0);
		await Promise.all(shutdown.map((callback) => callback()));
	});

	it("highlights a question's lines as it starts, before the model asks it", async () => {
		const { plan, sent, stored } = await prepare();
		const start = plan.tools.find((tool) => tool.id === "start-question");
		const first = stored.at(0)?.questions.at(0);
		if (start === undefined || !("execute" in start) || first === undefined)
			throw new Error("the plan should be there");

		await start.execute({ questionId: first.id }, toolOptions());

		expect(sent).toContainEqual({
			topic: "xhire-highlight",
			message: { path: "src/limiter.ts", start: 1, end: 2 },
		});
	});

	it("highlights nothing for a question that shows no code", async () => {
		const { plan, sent, stored } = await prepare({ finished: 1 });
		const start = plan.tools.find((tool) => tool.id === "start-question");
		const second = stored.at(0)?.questions.at(1);
		if (start === undefined || !("execute" in start) || second === undefined)
			throw new Error("the plan should be there");

		await start.execute({ questionId: second.id }, toolOptions());

		expect(sent.filter(({ topic }) => topic === "xhire-highlight")).toEqual([]);
	});

	describe("a call joined again", () => {
		it("mid-review, continues from the first question not finished", async () => {
			const { plan } = await prepare({ finished: 1, talkedMinutes: 7 });

			expect(plan.opening).toContain("continue from the first question");
			/** The 7 minutes talked, whatever the plan gives the question finished. */
			expect(plan.readContext?.()).toBe(`Clock: 7 of 30 minutes used, 23 left. ${NO_DEVICES}`);
		});

		it("after the review, goes on with the coding question, on the call's whole clock", async () => {
			const { plan } = await prepare({ finished: 3, talkedMinutes: 20 });

			expect(plan.opening).toContain("go on with the coding question");
			expect(plan.opening).toContain("written no code yet, brief them on the question first");
			expect(plan.readContext?.()).toBe(
				`Clock: 20 of 60 minutes used, 40 left. ${NO_DEVICES}\n\n${NO_CODE}`,
			);
		});

		it("after the review, tells the page, which moves on even when opened again", async () => {
			const { plan, sent, shutdown } = await prepare({ finished: 3 });

			plan.onStart?.(made(AgentSession.prototype, {}));

			await vi.waitFor(() =>
				expect(sent).toContainEqual({
					topic: "xhire-interview",
					message: { kind: "assessment-review-ended" },
				}),
			);
			await Promise.all(shutdown.map((callback) => callback()));
		});
	});

	describe("end-assessment-review", () => {
		it("is refused until D1 has every question finished", async () => {
			const { plan } = await prepare({ finished: 2 });
			const end = plan.tools.find((tool) => tool.id === "end-assessment-review");
			if (end === undefined || !("execute" in end)) throw new Error("the tool should be there");

			expect(await end.execute({}, toolOptions())).toEqual({
				refused: expect.stringContaining("1 questions"),
			});
		});
	});
});

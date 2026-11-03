import { gzipSync } from "node:zlib";
import { NoSuchKey } from "@aws-sdk/client-s3";
import { AgentSession } from "@livekit/agents";
import { migratedFile, QUESTION, seededInterview, seededInvitation, seedPlan } from "@test/db";
import { job, made, textReader } from "@test/livekit";
import {
	type ApplicationId,
	CODE_TOPIC,
	DEFAULT_VOICE,
	type InterviewId,
	type TaskMetadata,
} from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { technical } from "@/tasks/technical";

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
		expect(plan.instructions).toContain("Call read-solution before");
		expect(plan.instructions).toContain("call highlight-code silently just before");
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
		expect(plan.tools.map((tool) => tool.id)).toEqual(["read-solution", "highlight-code"]);
	});
});

it("opens in the call's language, by the interview's first step", async () => {
	const { plan } = await prepared();
	expect(plan.opening).toContain(
		'In Arabic, open the interview as step 1 of "How the interview goes"',
	);
});

it("gives the model read-solution and highlight-code", async () => {
	const { plan } = await prepared();
	expect(plan.tools.map((tool) => tool.id)).toEqual(["read-solution", "highlight-code"]);
});

describe("context", () => {
	it("says so while the code has not changed", async () => {
		const { plan } = await prepared();
		expect(plan.readContext?.()).toBe("The code has not changed since your last read.");
	});

	it("adds the note once the code changes", async () => {
		const { plan, later } = await prepared();
		later.streams.get(CODE_TOPIC)?.(
			textReader(JSON.stringify({ language: "python", code: "print(1)" })),
			{ identity: "candidate" },
		);
		await vi.waitFor(() =>
			expect(plan.readContext?.()).toMatch(/^The code changed since your last read\./),
		);
		expect(plan.readContext?.()).not.toContain("print(1)");
	});
});

it("listens for the candidate's camera once it starts", async () => {
	const { plan, later } = await prepared();
	expect(later.published).toHaveLength(0);
	plan.onStart?.(made(AgentSession.prototype, {}));
	expect(later.published).toHaveLength(1);
});

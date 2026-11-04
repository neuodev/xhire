import { describe, expect, it } from "vitest";

import { ApplicationIdSchema, asCvId, asSessionId, asUserId, InterviewIdSchema } from "@/ids";
import { storage } from "@/storage";

/** An application's id, in the paths below. */
const APPLICATION = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** An interview's id, in the paths below. */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** A session with the agent, in the paths below. */
const SESSION = asSessionId("8e76c2f1-1a2b-4c3d-8e9f-0a1b2c3d4e5f");

/** A candidate, and one of their CVs, in the paths below. */
const USER = asUserId("user_2Z");
const CV = asCvId("3f9ac0d2-5b6e-4f7a-9c8d-1e2f3a4b5c6d");

/**
 * Every path, written out. A path changed in storage.ts only moves where new files go, so one that
 * fails here is a data migration to plan, never a test to update in passing.
 */
describe("storage", () => {
	it("keeps an application's own files under its folder", () => {
		expect(storage.applications.root).toBe("applications/");
		expect(storage.applications.folder(APPLICATION)).toBe(`applications/${APPLICATION}/`);
	});

	it("keeps a submission's archive in its application's folder", () => {
		const folder = `applications/${APPLICATION}/assessment`;

		expect(storage.assessment.folder(APPLICATION)).toBe(`${folder}/`);
		expect(storage.assessment.bundle(APPLICATION)).toBe(`${folder}/repo.bundle`);
		expect(storage.assessment.issues(APPLICATION)).toBe(`${folder}/issues.json`);
		expect(storage.assessment.pulls(APPLICATION)).toBe(`${folder}/pulls.json`);
		expect(storage.assessment.head(APPLICATION)).toBe(`${folder}/head.tar.gz`);
	});

	it("keeps an interview's calls in its application's folder, by kind", () => {
		const interviews = `applications/${APPLICATION}/interviews`;
		const folder = storage.calls.folder(APPLICATION, "screening");

		expect(storage.calls.root(APPLICATION)).toBe(`${interviews}/`);
		expect(folder).toBe(`${interviews}/screening`);
		expect(storage.calls.folder(APPLICATION, "technical")).toBe(`${interviews}/technical`);
		expect(storage.calls.record({ folder, record: "transcript", room: "RM_9" })).toBe(
			`${interviews}/screening/transcript-RM_9.json`,
		);
		expect(storage.calls.record({ folder, record: "request", room: "RM_9" })).toBe(
			`${interviews}/screening/request-RM_9.json`,
		);
		expect(storage.calls.audio(folder)).toBe(`${interviews}/screening/audio-{utc}`);
		expect(storage.calls.camera(folder, "TR_1")).toBe(`${interviews}/screening/camera-TR_1-{utc}`);
	});

	it("keeps interviews' plans apart from the application's folder", () => {
		const root = `interviews/${APPLICATION}`;

		expect(storage.plans.root(APPLICATION)).toBe(`${root}/`);
		expect(storage.plans.folder(APPLICATION, INTERVIEW)).toBe(`${root}/${INTERVIEW}/`);
		expect(storage.plans.plan(APPLICATION, INTERVIEW)).toBe(`${root}/${INTERVIEW}/plan.json`);
	});

	it("keeps what each model was sent by whose it is", () => {
		const prompts = `prompts/${APPLICATION}`;

		expect(storage.prompts.folder("0b6f")).toBe("prompts/0b6f/");
		expect(storage.prompts.interviews(APPLICATION)).toBe(`${prompts}/interviews/`);
		expect(storage.prompts.interview(APPLICATION, INTERVIEW)).toBe(
			`${prompts}/interviews/${INTERVIEW}/`,
		);
		expect(storage.prompts.assessment(APPLICATION)).toBe(`${prompts}/assessment`);
		expect(storage.prompts.agent(SESSION)).toBe(`prompts/agent/${SESSION}/`);
		expect(storage.prompts.text("0b6f", "github", "pick")).toBe("prompts/0b6f/github/pick.txt");
		expect(storage.prompts.text("agent", "8e76", "turn-12")).toBe("prompts/agent/8e76/turn-12.txt");
	});

	it("keeps a prompt's schema, request and answer beside its text", () => {
		const prompt = "prompts/0b6f/github/pick.txt";

		expect(storage.prompts.schema(prompt)).toBe("prompts/0b6f/github/pick.schema.json");
		expect(storage.prompts.request(prompt)).toBe("prompts/0b6f/github/pick.request.json");
		expect(storage.prompts.attempt({ prompt, attempt: 2 })).toBe(
			"prompts/0b6f/github/pick-attempt-2.request.json",
		);
		expect(storage.prompts.answer(prompt)).toBe("prompts/0b6f/github/pick.json");
	});

	it("refuses a prompt's key that could climb the path, or is no prompt's", () => {
		expect(() => storage.prompts.text("0b6f", "..")).toThrow(/takes no part/);
		expect(() => storage.prompts.text("..", "cv")).toThrow(/takes no part/);
		expect(() => storage.prompts.text("0b6f", "a/b")).toThrow(/takes no part/);
		expect(() => storage.prompts.schema("prompts/0b6f/cv.json")).toThrow(/Not a prompt's key/);
	});

	it("keeps CVs, the libraries and Temporal's payloads under their own folders", () => {
		expect(storage.cvs.file(USER, CV)).toBe(`cvs/user_2Z/${CV}.pdf`);
		expect(storage.questions.leetcode).toBe("questions/leetcode");
		expect(storage.questions.archive).toBe("questions/leetcode.tar.gz");
		expect(storage.questions.file("leetcode", "two-sum", "e16f.png")).toBe(
			"questions/leetcode/two-sum/e16f.png",
		);
		expect(storage.assessments.curated).toBe("assessments/curated");
		expect(storage.assessments.archive).toBe("assessments/curated.tar.gz");
		expect(storage.temporal.payload("4c1d")).toBe("temporal/payloads/4c1d");
	});

	it("keeps the blog's images in a folder per post", () => {
		expect(storage.blog.folder).toBe("blog/");
		expect(storage.blog.image("3f9a", "8c2e.png")).toBe("blog/3f9a/8c2e.png");
		expect(storage.blog.image(storage.blog.media, "8c2e.png")).toBe("blog/media/8c2e.png");
	});
});

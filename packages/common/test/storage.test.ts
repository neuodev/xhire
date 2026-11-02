import { describe, expect, it } from "vitest";

import { storage } from "@/storage";

/**
 * Every path, written out. A path changed in storage.ts only moves where new files go, so one that
 * fails here is a data migration to plan, never a test to update in passing.
 */
describe("storage", () => {
	it("keeps an application's own files under its folder", () => {
		expect(storage.applications.root).toBe("applications/");
		expect(storage.applications.folder("0b6f")).toBe("applications/0b6f/");
	});

	it("keeps a submission's archive in its application's folder", () => {
		expect(storage.assessment.folder("0b6f")).toBe("applications/0b6f/assessment/");
		expect(storage.assessment.bundle("0b6f")).toBe("applications/0b6f/assessment/repo.bundle");
		expect(storage.assessment.issues("0b6f")).toBe("applications/0b6f/assessment/issues.json");
		expect(storage.assessment.pulls("0b6f")).toBe("applications/0b6f/assessment/pulls.json");
		expect(storage.assessment.head("0b6f")).toBe("applications/0b6f/assessment/head.tar.gz");
	});

	it("keeps an interview's calls in its application's folder, by kind", () => {
		const folder = storage.calls.folder("0b6f", "screening");

		expect(storage.calls.root("0b6f")).toBe("applications/0b6f/interviews/");
		expect(folder).toBe("applications/0b6f/interviews/screening");
		expect(storage.calls.folder("0b6f", "technical")).toBe(
			"applications/0b6f/interviews/technical",
		);
		expect(storage.calls.record({ folder, record: "transcript", room: "RM_9" })).toBe(
			"applications/0b6f/interviews/screening/transcript-RM_9.json",
		);
		expect(storage.calls.record({ folder, record: "request", room: "RM_9" })).toBe(
			"applications/0b6f/interviews/screening/request-RM_9.json",
		);
		expect(storage.calls.audio(folder)).toBe("applications/0b6f/interviews/screening/audio-{utc}");
		expect(storage.calls.camera(folder, "TR_1")).toBe(
			"applications/0b6f/interviews/screening/camera-TR_1-{utc}",
		);
	});

	it("keeps interviews' plans apart from the application's folder", () => {
		expect(storage.plans.root("0b6f")).toBe("interviews/0b6f/");
		expect(storage.plans.folder("0b6f", "7c1e")).toBe("interviews/0b6f/7c1e/");
		expect(storage.plans.plan("0b6f", "7c1e")).toBe("interviews/0b6f/7c1e/plan.json");
	});

	it("keeps what each model was sent by whose it is", () => {
		expect(storage.prompts.folder("0b6f")).toBe("prompts/0b6f/");
		expect(storage.prompts.interviews("0b6f")).toBe("prompts/0b6f/interviews/");
		expect(storage.prompts.interview("0b6f", "7c1e")).toBe("prompts/0b6f/interviews/7c1e/");
		expect(storage.prompts.assessment("0b6f")).toBe("prompts/0b6f/assessment");
		expect(storage.prompts.agent("8e76")).toBe("prompts/agent/8e76/");
		expect(storage.prompts.text("0b6f", "github", "pick")).toBe("prompts/0b6f/github/pick.txt");
		expect(storage.prompts.text("agent", "8e76", "turn-12")).toBe("prompts/agent/8e76/turn-12.txt");
	});

	it("keeps a prompt's schema, request and answer beside its text", () => {
		const prompt = "prompts/0b6f/github/pick.txt";

		expect(storage.prompts.schema(prompt)).toBe("prompts/0b6f/github/pick.schema.json");
		expect(storage.prompts.request(prompt)).toBe("prompts/0b6f/github/pick.request.json");
		expect(storage.prompts.answer(prompt)).toBe("prompts/0b6f/github/pick.json");
	});

	it("refuses a prompt's key that could climb the path, or is no prompt's", () => {
		expect(() => storage.prompts.text("0b6f", "..")).toThrow(/takes no part/);
		expect(() => storage.prompts.text("..", "cv")).toThrow(/takes no part/);
		expect(() => storage.prompts.text("0b6f", "a/b")).toThrow(/takes no part/);
		expect(() => storage.prompts.schema("prompts/0b6f/cv.json")).toThrow(/Not a prompt's key/);
	});

	it("keeps CVs, the libraries and Temporal's payloads under their own folders", () => {
		expect(storage.cvs.file("user_2Z", "3f9a")).toBe("cvs/user_2Z/3f9a.pdf");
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

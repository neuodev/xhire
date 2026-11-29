import { describe, expect, it } from "vitest";

import { ApplicationIdSchema, asCvId, asSessionId, asUserId, PlaygroundCallIdSchema } from "@/ids";
import { BUCKET_BY_DEPLOYMENT, photoExtension, photoType, storage } from "@/storage";

/** An application's id, in the paths below. */
const APPLICATION = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** A session with the agent, in the paths below. */
const SESSION = asSessionId("8e76c2f1-1a2b-4c3d-8e9f-0a1b2c3d4e5f");

/** A playground call, in the paths below. */
const CALL = PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03");

/** A candidate, and one of their CVs, in the paths below. */
const USER = asUserId("5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c");
const CV = asCvId("3f9ac0d2-5b6e-4f7a-9c8d-1e2f3a4b5c6d");

/** The application's folder, which holds everything below of its own. */
const FOLDER = `applications/${APPLICATION}`;

/** Its keys, as storage shapes them. */
const application = storage.applications;

/** The three files of a request to Clef, in its folder. */
function clefFiles(folder: string) {
	return {
		prompt: `${folder}/prompt.txt`,
		questions: `${folder}/questions.json`,
		answer: `${folder}/answer.json`,
	};
}

/**
 * Every path, written out. A path changed in storage.ts only moves where new files go, so one that
 * fails here is a data migration to plan, never a test to update in passing.
 */
describe("BUCKET_BY_DEPLOYMENT", () => {
	it("gives each deployment its own bucket", () => {
		expect(BUCKET_BY_DEPLOYMENT).toEqual({ main: "xhire", preview: "xhire-preview" });
	});
});

describe("storage", () => {
	it("keeps an application's own files under its folder", () => {
		expect(application.root).toBe("applications");
		expect(application.folder(APPLICATION)).toBe(FOLDER);
	});

	it("keeps each request analysing the candidate sent Clef in a folder of its own, a request per source", () => {
		const prompts = `${FOLDER}/analysis/prompts`;
		const analysis = application.analysis.prompts;

		expect(application.analysis.folder(APPLICATION)).toBe(`${FOLDER}/analysis`);
		expect(analysis.folder(APPLICATION)).toBe(prompts);
		expect(analysis.cv.folder(APPLICATION)).toBe(`${prompts}/cv`);
		expect(analysis.cv.files(APPLICATION)).toEqual(clefFiles(`${prompts}/cv`));
		expect(analysis.linkedin.files(APPLICATION)).toEqual(clefFiles(`${prompts}/linkedin`));
		expect(analysis.github.folder(APPLICATION)).toBe(`${prompts}/github`);
		expect(analysis.github.pick.files(APPLICATION)).toEqual(clefFiles(`${prompts}/github/pick`));
		expect(analysis.github.pullRequests.files(APPLICATION)).toEqual(
			clefFiles(`${prompts}/github/pull-requests`),
		);
		expect(analysis.github.repositories.folder(APPLICATION)).toBe(`${prompts}/github/repositories`);
		expect(analysis.github.repositories.repository.files(APPLICATION, "ledger")).toEqual(
			clefFiles(`${prompts}/github/repositories/ledger`),
		);
	});

	it.each(["cv", "linkedin", "github"] as const)(
		"keeps the request for the %s's summary with what analysing it sent",
		(source) => {
			const summary = application.analysis.prompts.summary[source];
			const folder = `${FOLDER}/analysis/prompts/summary/${source}`;

			expect(summary.folder(APPLICATION)).toBe(folder);
			expect(summary.prompt(APPLICATION)).toBe(`${folder}/prompt.txt`);
			expect(summary.schema(APPLICATION)).toBe(`${folder}/schema.json`);
			expect(summary.attempt(APPLICATION, 2)).toBe(`${folder}/attempt-2.json`);
			expect(summary.answer(APPLICATION)).toBe(`${folder}/answer.json`);
		},
	);

	it("keeps the sources' summaries in one folder of analysis's prompts", () => {
		expect(application.analysis.prompts.summary.folder(APPLICATION)).toBe(
			`${FOLDER}/analysis/prompts/summary`,
		);
	});

	it("keeps the request for the assessment's and each interview's summary in its own prompts", () => {
		const assessment = application.assessment.prompts.summary;
		const screening = application.interviews.screening.prompts.summary;
		const technical = application.interviews.technical.prompts.summary;

		expect(assessment.folder(APPLICATION)).toBe(`${FOLDER}/assessment/prompts/summary`);
		expect(screening.folder(APPLICATION)).toBe(`${FOLDER}/interviews/screening/prompts/summary`);
		expect(technical.answer(APPLICATION)).toBe(
			`${FOLDER}/interviews/technical/prompts/summary/answer.json`,
		);
	});

	it("names each of a request's files on its own", () => {
		const cv = application.analysis.prompts.cv;
		const folder = `${FOLDER}/analysis/prompts/cv`;

		expect(cv.prompt(APPLICATION)).toBe(`${folder}/prompt.txt`);
		expect(cv.questions(APPLICATION)).toBe(`${folder}/questions.json`);
		expect(cv.answer(APPLICATION)).toBe(`${folder}/answer.json`);
	});

	it("refuses a repository's name that could climb the path", () => {
		const repository = application.analysis.prompts.github.repositories.repository;

		expect(() => repository.folder(APPLICATION, "..")).toThrow(/takes no name/);
		expect(() => repository.prompt(APPLICATION, "a/b")).toThrow(/takes no name/);
		expect(() => repository.files(APPLICATION, "")).toThrow(/takes no name/);
	});

	it("keeps a submission's archive, and what evaluating it sent Clef, in its application's folder", () => {
		const folder = `${FOLDER}/assessment`;
		const assessment = application.assessment;

		expect(assessment.folder(APPLICATION)).toBe(folder);
		expect(assessment.bundle(APPLICATION)).toBe(`${folder}/repo.bundle`);
		expect(assessment.issues(APPLICATION)).toBe(`${folder}/issues.json`);
		expect(assessment.pulls(APPLICATION)).toBe(`${folder}/pulls.json`);
		expect(assessment.head(APPLICATION)).toBe(`${folder}/head.tar.gz`);
		expect(assessment.prompts.folder(APPLICATION)).toBe(`${folder}/prompts`);
		expect(assessment.prompts.evaluation.files(APPLICATION)).toEqual(
			clefFiles(`${folder}/prompts/evaluation`),
		);
	});

	it.each(["screening", "technical"] as const)(
		"keeps the %s interview's plan, calls and the request that wrote its plan in its own folder",
		(kind) => {
			const folder = `${FOLDER}/interviews/${kind}`;
			const interview = application.interviews[kind];
			const plan = interview.prompts.plan;

			expect(application.interviews.folder(APPLICATION)).toBe(`${FOLDER}/interviews`);
			expect(interview.folder(APPLICATION)).toBe(folder);
			expect(interview.plan(APPLICATION)).toBe(`${folder}/plan.json`);
			expect(interview.prompts.folder(APPLICATION)).toBe(`${folder}/prompts`);
			expect(plan.folder(APPLICATION)).toBe(`${folder}/prompts/plan`);
			expect(plan.prompt(APPLICATION)).toBe(`${folder}/prompts/plan/prompt.txt`);
			expect(plan.schema(APPLICATION)).toBe(`${folder}/prompts/plan/schema.json`);
			expect(plan.attempt(APPLICATION, 2)).toBe(`${folder}/prompts/plan/attempt-2.json`);
		},
	);

	it("names a call's files in its interview's calls folder, by its room", () => {
		const calls = application.interviews.screening.calls;
		const folder = `${FOLDER}/interviews/screening/calls`;

		expect(calls.folder(APPLICATION)).toBe(folder);
		expect(calls.record(APPLICATION, "transcript", "RM_9")).toBe(`${folder}/transcript-RM_9.json`);
		expect(calls.record(APPLICATION, "editor", "RM_9")).toBe(`${folder}/editor-RM_9.json`);
		expect(calls.audio(APPLICATION)).toBe(`${folder}/audio-{utc}`);
		expect(calls.camera(APPLICATION, "TR_1")).toBe(`${folder}/camera-TR_1-{utc}`);
	});

	it("names an interview's final video and what builds it in the calls folder given", () => {
		const video = application.interviews.video;
		const folder = application.interviews.screening.calls.folder(APPLICATION);

		expect(video.final(folder)).toBe(`${folder}/final.mp4`);
		expect(video.timeline(folder)).toBe(`${folder}/timeline.json`);
		expect(video.audio(folder)).toBe(`${folder}/audio.m4a`);
		expect(video.slate(folder)).toBe(`${folder}/slate.svg`);
		expect(video.segment({ folder, index: 7 })).toBe(`${folder}/segment-0007.mp4`);
	});

	it("keeps what evaluating each interview sent Clef: one request for screening, one per half for technical", () => {
		const screening = application.interviews.screening.prompts.evaluation;
		const technical = application.interviews.technical.prompts.evaluation;
		const interviews = `${FOLDER}/interviews`;

		expect(screening.folder(APPLICATION)).toBe(`${interviews}/screening/prompts/evaluation`);
		expect(screening.files(APPLICATION)).toEqual(
			clefFiles(`${interviews}/screening/prompts/evaluation`),
		);
		expect(technical.folder(APPLICATION)).toBe(`${interviews}/technical/prompts/evaluation`);
		expect(technical.review.files(APPLICATION)).toEqual(
			clefFiles(`${interviews}/technical/prompts/evaluation/review`),
		);
		expect(technical.coding.files(APPLICATION)).toEqual(
			clefFiles(`${interviews}/technical/prompts/evaluation/coding`),
		);
	});

	it("keeps each turn an agent session sent Claude in its own folder, which belongs to no application", () => {
		expect(storage.agent.folder(SESSION)).toBe(`agent/${SESSION}`);
		expect(storage.agent.prompts.folder(SESSION)).toBe(`agent/${SESSION}/prompts`);
		expect(storage.agent.prompts.turn(SESSION, 12)).toBe(`agent/${SESSION}/prompts/turn-12.json`);
	});

	it("keeps each playground call in its own folder, which belongs to no application", () => {
		const folder = `playground/calls/${CALL}`;
		expect(storage.playground.folder(CALL)).toBe(folder);
		expect(storage.playground.record(CALL, "transcript", "RM_9kFi")).toBe(
			`${folder}/transcript-RM_9kFi.json`,
		);
		expect(storage.playground.audio(CALL)).toBe(`${folder}/audio-{utc}`);
		expect(storage.playground.camera(CALL, "TR_1")).toBe(`${folder}/camera-TR_1-{utc}`);
	});

	it("keeps CVs, the libraries and Temporal's payloads under their own folders", () => {
		expect(storage.cvs.file(USER, CV)).toBe(`cvs/${USER}/${CV}.pdf`);
		expect(storage.questions.leetcode).toBe("questions/leetcode");
		expect(storage.questions.archive).toBe("questions/leetcode.tar.gz");
		expect(storage.questions.file("leetcode", "two-sum", "e16f.png")).toBe(
			"questions/leetcode/two-sum/e16f.png",
		);
		expect(storage.assessments.curated).toBe("assessments/curated");
		expect(storage.assessments.archive).toBe("assessments/curated.tar.gz");
		expect(storage.temporal.payload("4c1d")).toBe("temporal/payloads/4c1d");
	});

	it("keeps the VPS's Terraform state under terraform, where infra/main.tf's backend reads it", () => {
		expect(storage.terraform.state).toBe("terraform/vps.tfstate");
	});

	it("keeps the VPS's Postgres backups under backups, where infra/vps/backup/backup.sh writes them", () => {
		expect(storage.backups.postgres).toBe("backups/postgres");
	});

	it("keeps the blog's images in a folder per post", () => {
		expect(storage.blog.folder).toBe("blog");
		expect(storage.blog.image("3f9a", "8c2e.png")).toBe("blog/3f9a/8c2e.png");
		expect(storage.blog.image(storage.blog.media, "8c2e.png")).toBe("blog/media/8c2e.png");
	});

	it("keeps users' photos in a folder per user", () => {
		expect(storage.photo(USER, "8c2e.jpg")).toBe(`photos/${USER}/8c2e.jpg`);
	});
});

describe("photoExtension", () => {
	it("names the extension a photo is kept under, and none for another type", () => {
		expect(photoExtension("image/jpeg")).toBe("jpg");
		expect(photoExtension("image/png")).toBe("png");
		expect(photoExtension("image/webp")).toBeNull();
	});
});

describe("photoType", () => {
	it("reads a photo's type from its key's extension, and none for another", () => {
		expect(photoType(storage.photo(USER, "8c2e.jpg"))).toBe("image/jpeg");
		expect(photoType(storage.photo(USER, "8c2e.png"))).toBe("image/png");
		expect(photoType(storage.photo(USER, "8c2e.webp"))).toBeNull();
		expect(photoType(storage.photo(USER, "jpg"))).toBeNull();
	});
});

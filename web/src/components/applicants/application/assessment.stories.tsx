import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId } from "@xhire/common";
import type { AssessmentReport, AssessmentSubmission } from "@xhire/db/schemas";

import {
	ApplicationAssessment,
	ApplicationAssessmentSkeleton,
	type AssessmentRecord,
} from "@/components/applicants/application/assessment";

/**
 * An application's Assessment tab, at each of its views. Its code: where the candidate stands
 * until they submit (assigned, opened, gone quiet), with when it was assigned and opened; the
 * repository once evaluated, its files beside the rail of what evaluating it found (summary,
 * checks, how it's built, the repository, files that may hold secrets); submitted and not yet
 * evaluated; a repository that could not be read, or is not kept yet; and the panes while the
 * repository downloads. Its instructions: the task the candidate read beside the same rail, or none
 * set. Also a job left with no assessment, a long rail, and each view while it loads. The
 * repository's download, a fetch of the page's head route, is answered in the story (answerHead),
 * each story at an address of its own, as the browser keeps a downloaded repository in the Cache
 * API by it. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Assessment",
	component: ApplicationAssessment,
	args: { view: "code", state: "evaluated", record: null, head: "/storybook/assessment/ready" },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col overflow-y-auto bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ApplicationAssessment>;

export default meta;

/** A story of the tab. */
type Story = StoryObj<typeof meta>;

/** The application the assessment is part of. */
const APPLICATION = asApplicationId("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60");

/** A submission assigned on 23 Oct 2026, nothing opened or submitted yet. */
const ASSIGNED: AssessmentSubmission = {
	applicationId: APPLICATION,
	assignedAt: Date.UTC(2026, 9, 23),
	openedAt: null,
	submittedAt: null,
	repositoryUrl: null,
	dormantAt: null,
};

/** Opened on 24 Oct 2026, not submitted yet. */
const OPENED: AssessmentSubmission = { ...ASSIGNED, openedAt: Date.UTC(2026, 9, 24) };

/** Opened, then the reminders gave up on 31 Oct 2026. */
const DORMANT: AssessmentSubmission = { ...OPENED, dormantAt: Date.UTC(2026, 9, 31) };

/** Submitted on 27 Oct 2026. */
const SUBMITTED: AssessmentSubmission = {
	...OPENED,
	submittedAt: Date.UTC(2026, 9, 27),
	repositoryUrl: "https://github.com/galal-ahmed/rate-limiter",
};

/** What our code measured of the repository: 18 files, 6 of them tests, one committed secret. */
const MEASURED: NonNullable<AssessmentReport["summary"]> = {
	tree: {
		files: 18,
		sourceFiles: 9,
		testFiles: 6,
		docsFiles: 1,
		ci: [],
		secrets: [".env.production"],
		dependencyUpdates: false,
		securityPolicy: false,
		truncated: false,
	},
	files: { read: 16, unread: 2 },
	commits: { total: 34, conventional: { level: "most", commits: 30, conventional: 26 } },
	pullRequests: { total: 3, merged: 3 },
	issues: { total: 0, closed: 0 },
};

/** A report of every kind of check, with a committed secret. */
const REPORT: AssessmentReport = {
	skipped: null,
	rubric: ["Limits each key", "Refills on time", "Handles Redis going down", "Documents it"],
	summary: MEASURED,
	answers: {
		"rubric-1": { met: 0.9, "partly-met": 0.1 },
		"rubric-2": { "partly-met": 0.7, met: 0.3 },
		"rubric-3": { "not-met": 0.8, met: 0.2 },
		"rubric-4": { unclear: 0.6, met: 0.4 },
		structure: { conventional: 0.7, deliberate: 0.3 },
		architecture: { layered: 1 },
		testing: { partial: 0.6, thorough: 0.4 },
		"error-handling": { basic: 0.8, deliberate: 0.2 },
		security: { basic: 0.7, risky: 0.3 },
		docs: { usage: 0.9, minimal: 0.1 },
		commits: { logical: 0.8, mixed: 0.2 },
		"pull-requests": { focused: 1 },
	},
	prompt: null,
};

/** A report of a submission whose repository could not be read. */
const SKIPPED: AssessmentReport = {
	skipped: "unreadable",
	rubric: [],
	summary: null,
	answers: {},
	prompt: null,
};

/** The task the candidate read, in Markdown. */
const INSTRUCTIONS = [
	"## Context",
	"",
	"Our public API is called by thousands of clients. Some call it far more often than others, and slow it down for everyone.",
	"",
	"## Task",
	"",
	"Build a rate limiter that allows each API key at most **100 requests a minute**, and rejects the rest with `429 Too Many Requests`.",
	"",
	"- Keep the counts in Redis, so every instance of the API shares them.",
	"- Refill each key's allowance on time, without a job that runs every second.",
	"- Say what happens when Redis is down.",
	"",
	"## What we look at",
	"",
	"1. That it limits each key, and only that key.",
	"2. How it is tested.",
	"3. How you explain your choices in the README.",
].join("\n");

/** An evaluated submission. */
const EVALUATED: AssessmentRecord = {
	submission: SUBMITTED,
	report: REPORT,
	title: "Rate limiter",
	instructions: INSTRUCTIONS,
	summary:
		"A clean token bucket on Redis, with a test per rule. Thin on what happens when Redis is down, and the README stops at how to run it.",
};

/** The candidate's repository, as GitHub would hand it: a small rate limiter. */
const FILES: { path: string; text: string }[] = [
	{
		path: "README.md",
		text: "# Rate limiter\n\nA token bucket per API key, kept in Redis.\n\n```sh\npnpm test\n```\n",
	},
	{
		path: "src/limiter.ts",
		text: [
			"export class Limiter {",
			"\tconstructor(private readonly redis: Redis, private readonly capacity: number) {}",
			"",
			"\tasync take(key: string): Promise<boolean> {",
			'\t\tconst left = await this.redis.decr("tokens:" + key);',
			"\t\treturn left >= 0;",
			"\t}",
			"}",
			"",
		].join("\n"),
	},
	{ path: ".env.production", text: "REDIS_URL=redis://cache.internal:6379\n" },
];

/** A tar's block, in bytes. */
const BLOCK = 512;

/** Where a ustar header keeps an entry's size, and its type, in bytes from its start. */
const SIZE_AT = 124;
const TYPE_AT = 156;

/** The width of a header's size field, in octal digits, before its NUL. */
const SIZE_DIGITS = 11;

/** The radix a header's numbers are written in. */
const OCTAL = 8;

/** The answer for a repository not kept. */
const NOT_FOUND = 404;

/** Writes a header's text and a file's text as UTF-8 bytes. */
const encoder = new TextEncoder();

/** `bytes` rounded up to whole blocks, zero-padded: 5 bytes → 512; 513 → 1,024. */
function padToBlocks(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	const padded = new Uint8Array(Math.ceil(bytes.length / BLOCK) * BLOCK);
	padded.set(bytes);
	return padded;
}

/**
 * One file as a tar entry: a header block with its path, its size in octal and its type ("0", a
 * file), which is all @xhire/common's readTarball reads, then its bytes, padded to whole blocks.
 *   ".env.production", 38 bytes → header ".env.production" … "00000000046" … "0", then one block
 */
function writeEntry(file: { path: string; text: string }): Uint8Array<ArrayBuffer>[] {
	const bytes = encoder.encode(file.text);
	const header = new Uint8Array(BLOCK);
	header.set(encoder.encode(file.path), 0);
	header.set(encoder.encode(bytes.length.toString(OCTAL).padStart(SIZE_DIGITS, "0")), SIZE_AT);
	header.set(encoder.encode("0"), TYPE_AT);
	return [header, padToBlocks(bytes)];
}

/**
 * The repository as the head route answers it: each file's entry one after another, then the two
 * empty blocks that end a tar, joined by a Blob, gzipped.
 */
function gzipRepository(): Response {
	const tarball = new Blob([...FILES.flatMap(writeEntry), new Uint8Array(2 * BLOCK)]);
	const gzipped = tarball.stream().pipeThrough(new CompressionStream("gzip"));
	return new Response(gzipped, { headers: { "content-type": "application/gzip" } });
}

/**
 * Answers the download at `path` by `answer`, and every other fetch as the browser would, until
 * the story is left.
 */
function answerHead(path: string, answer: () => Promise<Response>): () => () => void {
	return () => {
		const real = globalThis.fetch;
		globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
			const asked = input instanceof Request ? input.url : String(input);
			if (new URL(asked, location.origin).pathname === path) return answer();
			return real(input, init);
		};
		return () => {
			globalThis.fetch = real;
		};
	};
}

/** A download that never ends, so the code stays on its way. */
function never(): Promise<Response> {
	return new Promise(() => {});
}

/** Evaluated: the repository's files beside the whole rail. */
export const Evaluated: Story = {
	args: { record: EVALUATED },
	beforeEach: answerHead("/storybook/assessment/ready", async () => gzipRepository()),
};

/** Submitted and not yet evaluated: the rail holds only the repository, when and where. */
export const Submitted: Story = {
	args: {
		state: "submitted",
		record: { ...EVALUATED, report: null, summary: null },
		head: "/storybook/assessment/submitted",
	},
	beforeEach: answerHead("/storybook/assessment/submitted", async () => gzipRepository()),
};

/** The repository on its way: the panes' lines beside the whole rail. */
export const Downloading: Story = {
	args: { record: EVALUATED, head: "/storybook/assessment/downloading" },
	beforeEach: answerHead("/storybook/assessment/downloading", never),
};

/** Submitted, its repository not kept yet: the code's picture, and that it is on its way. */
export const NotKept: Story = {
	args: {
		state: "submitted",
		record: { ...EVALUATED, report: null, summary: null },
		head: "/storybook/assessment/missing",
	},
	beforeEach: answerHead(
		"/storybook/assessment/missing",
		async () => new Response(null, { status: NOT_FOUND }),
	),
};

/** A repository that could not be read: the code's picture, and why, beside the repository. */
export const Unreadable: Story = {
	args: { record: { ...EVALUATED, report: SKIPPED, summary: null } },
};

/** Assigned, not opened yet: where they stand, beside when it was assigned. */
export const Assigned: Story = {
	args: {
		state: "assigned",
		record: { ...EVALUATED, submission: ASSIGNED, report: null, summary: null },
	},
};

/** Opened, not submitted yet: where they stand, beside when it was assigned and opened. */
export const Opened: Story = {
	args: {
		state: "opened",
		record: { ...EVALUATED, submission: OPENED, report: null, summary: null },
	},
};

/** Gone quiet after the reminders: where they stand, beside when the reminders gave up. */
export const Dormant: Story = {
	args: {
		state: "dormant",
		record: { ...EVALUATED, submission: DORMANT, report: null, summary: null },
	},
};

/** The task the candidate read, under its title, beside the whole rail. */
export const Instructions: Story = { args: { view: "instructions", record: EVALUATED } };

/** No instructions set: the view's picture, and that there are none. */
export const NoInstructions: Story = {
	args: { view: "instructions", record: { ...EVALUATED, instructions: null } },
};

/** A long rail: many long checks and several files that may hold secrets. */
export const LongRail: Story = {
	args: {
		view: "instructions",
		record: {
			...EVALUATED,
			report: {
				...REPORT,
				rubric: [
					"Limits each API key to 100 requests a minute, and no other key",
					"Refills each key's allowance on time, without a job that runs every second",
					"Says what happens when Redis is down, and fails open or closed on purpose",
					"Answers a rejected request with 429 and a Retry-After header",
					"Tests the limit, the refill and Redis going down",
					"Explains its choices in the README",
				],
				answers: {
					...REPORT.answers,
					"rubric-5": { met: 0.55, "partly-met": 0.45 },
					"rubric-6": { "not-met": 0.9, unclear: 0.1 },
				},
				summary: {
					...MEASURED,
					tree: {
						...MEASURED.tree,
						secrets: [
							".env.production",
							"config/redis/credentials.production.json",
							"deploy/keys/id_rsa",
						],
					},
				},
			},
		},
	},
};

/** A job left with no assessment: the stage's picture, and where the applicant stands. */
export const NoAssessment: Story = { args: { state: "assigned", record: null } };

/** The code while the tab loads: the panes, beside the rail's cards. */
export const LoadingCode: Story = { render: () => <ApplicationAssessmentSkeleton view="code" /> };

/** The instructions while the tab loads: a title and lines, beside the rail's cards. */
export const LoadingInstructions: Story = {
	render: () => <ApplicationAssessmentSkeleton view="instructions" />,
};

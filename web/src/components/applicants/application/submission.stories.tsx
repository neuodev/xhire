import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";

import { Standing, useDate } from "@/components/applicants/application/panel";
import {
	SubmissionCode,
	SubmissionCodeSkeleton,
} from "@/components/applicants/application/submission";
import { Properties, Property, PropertyCard } from "@/components/common/document";

/**
 * The submitted repository on an application's Assessment tab, read-only in the technical
 * interview's panes, beside the tab's rail: its files and README once it and the viewer are here;
 * while they are on their way; a repository not kept yet; a download that failed, with the way to
 * try it again; and the panes while the tab loads. The repository's download, a fetch of the page's
 * head route, is answered in the story (answerHead), each story at an address of its own, as the
 * browser keeps a downloaded repository in the Cache API by it. Files and code keep to the left in
 * Arabic too. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Submission",
	component: SubmissionCode,
	args: { url: "/storybook/submission/ready", rail: <Rail />, missing: <Missing /> },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SubmissionCode>;

export default meta;

/** A story of the code. */
type Story = StoryObj<typeof meta>;

/** When the repository was submitted, in ms since the epoch: 27 Oct 2026. */
const SUBMITTED_AT = Date.UTC(2026, 9, 27);

/** The tab's rail, standing for the assessment's: when it was submitted. */
function Rail() {
	const t = useTranslations();
	const date = useDate();
	return (
		<Properties label={t("applicants.fields.label")}>
			<PropertyCard title={t("document.properties")}>
				<Property label={t("applicants.states.submitted")}>{date(SUBMITTED_AT)}</Property>
			</PropertyCard>
		</Properties>
	);
}

/** What the tab shows for a repository not kept yet. */
function Missing() {
	const t = useTranslations("applicants.application");
	return (
		<Standing
			stage="assessment"
			title={t("views.code")}
			intro={t("assessment.missing")}
			rail={<Rail />}
		/>
	);
}

/** The candidate's repository, as GitHub would hand it: a small rate limiter, tested. */
const FILES: { path: string; text: string }[] = [
	{
		path: "README.md",
		text: [
			"# Rate limiter",
			"",
			"A token bucket per client, refilled every second, kept in Redis.",
			"",
			"## Running it",
			"",
			"```sh",
			"pnpm install",
			"pnpm test",
			"```",
			"",
		].join("\n"),
	},
	{
		path: "src/limiter.ts",
		text: [
			"export class Limiter {",
			"\tprivate tokens = new Map<string, number>();",
			"",
			"\tconstructor(private readonly capacity: number) {}",
			"",
			"\ttake(client: string): boolean {",
			"\t\tconst left = this.tokens.get(client) ?? this.capacity;",
			"\t\tif (left === 0) return false;",
			"\t\tthis.tokens.set(client, left - 1);",
			"\t\treturn true;",
			"\t}",
			"}",
			"",
		].join("\n"),
	},
	{
		path: "test/limiter.test.ts",
		text: [
			'import { expect, it } from "vitest";',
			'import { Limiter } from "../src/limiter";',
			"",
			'it("refuses a client past its capacity", () => {',
			"\tconst limiter = new Limiter(1);",
			'\texpect(limiter.take("galal")).toBe(true);',
			'\texpect(limiter.take("galal")).toBe(false);',
			"});",
			"",
		].join("\n"),
	},
	{ path: "package.json", text: '{\n\t"name": "rate-limiter",\n\t"version": "1.0.0"\n}\n' },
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

/** The answer for a download that failed. */
const UNAVAILABLE = 503;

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
 *   "package.json", 47 bytes → header "package.json" … "00000000057" … "0", then one block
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

/** The repository and the viewer here: its files, its README open, beside the rail. */
export const Ready: Story = {
	beforeEach: answerHead("/storybook/submission/ready", async () => gzipRepository()),
};

/** The repository on its way: the panes' lines, beside the rail. */
export const Downloading: Story = {
	args: { url: "/storybook/submission/downloading" },
	beforeEach: answerHead("/storybook/submission/downloading", never),
};

/** No repository kept yet: what the tab hands it for that. */
export const NotKept: Story = {
	args: { url: "/storybook/submission/missing" },
	beforeEach: answerHead(
		"/storybook/submission/missing",
		async () => new Response(null, { status: NOT_FOUND }),
	),
};

/** The download failed: what failed, with the way to try again, which fails again. */
export const Failed: Story = {
	args: { url: "/storybook/submission/failed" },
	beforeEach: answerHead(
		"/storybook/submission/failed",
		async () => new Response(null, { status: UNAVAILABLE }),
	),
};

/** The panes while the tab loads. */
export const Loading: Story = { render: () => <SubmissionCodeSkeleton rail={<Rail />} /> };

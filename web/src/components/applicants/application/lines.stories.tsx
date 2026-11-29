import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AskedLines } from "@/components/applicants/application/lines";
import { CARD } from "@/components/common/list";

/**
 * The lines of the submitted repository a technical interview's question asked about, under where
 * they are, at the foot of the question's card: the lines once the repository is here, numbered as
 * in their file; while it downloads; and only where they are for a repository not kept, a download
 * that failed, a file not in it, or lines past its end. The repository's download, a fetch of the
 * page's head route, is answered in the story (answerHead), each story at an address of its own, as
 * the browser keeps a downloaded repository in the Cache API by it. Code reads left to right in
 * Arabic too. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Lines",
	component: AskedLines,
	args: { code: { path: "src/limiter.ts", from: 6, to: 11 }, url: "/storybook/lines/ready" },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-3xl p-8">
				<div className={CARD}>
					<p dir="ltr" className="px-4 py-2.5 text-body-md text-ink">
						Why does take() read the bucket before it checks the client?
					</p>
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof AskedLines>;

export default meta;

/** A story of the lines. */
type Story = StoryObj<typeof meta>;

/** The candidate's repository, as GitHub would hand it: a small rate limiter. */
const FILES: { path: string; text: string }[] = [
	{ path: "README.md", text: "# Rate limiter\n\nA token bucket per client.\n" },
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
 *   "README.md", 44 bytes → header "README.md" … "00000000054" … "0", then one block of bytes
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

/** A download that never ends, so the lines stay on their way. */
function never(): Promise<Response> {
	return new Promise(() => {});
}

/** The asked lines of the rate limiter, numbered 6 to 11 as in their file. */
export const Ready: Story = {
	beforeEach: answerHead("/storybook/lines/ready", async () => gzipRepository()),
};

/** A single line asked about: where it is names the line alone. */
export const OneLine: Story = {
	args: { code: { path: "src/limiter.ts", from: 8, to: 8 }, url: "/storybook/lines/one" },
	beforeEach: answerHead("/storybook/lines/one", async () => gzipRepository()),
};

/** The repository on its way: the lines' place, under where they are. */
export const Downloading: Story = {
	args: { url: "/storybook/lines/downloading" },
	beforeEach: answerHead("/storybook/lines/downloading", never),
};

/** No repository kept: only where the lines are. */
export const Missing: Story = {
	args: { url: "/storybook/lines/missing" },
	beforeEach: answerHead(
		"/storybook/lines/missing",
		async () => new Response(null, { status: NOT_FOUND }),
	),
};

/** The download failed: only where the lines are. */
export const Failed: Story = {
	args: { url: "/storybook/lines/failed" },
	beforeEach: answerHead(
		"/storybook/lines/failed",
		async () => new Response(null, { status: UNAVAILABLE }),
	),
};

/** A file the repository does not have: only where the lines are. */
export const FileNotKept: Story = {
	args: { code: { path: "src/bucket.ts", from: 1, to: 4 }, url: "/storybook/lines/no-file" },
	beforeEach: answerHead("/storybook/lines/no-file", async () => gzipRepository()),
};

/** Lines past the file's end: only where they are. */
export const PastTheEnd: Story = {
	args: {
		code: { path: "README.md", from: 40, to: 48 },
		url: "/storybook/lines/past-the-end",
	},
	beforeEach: answerHead("/storybook/lines/past-the-end", async () => gzipRepository()),
};

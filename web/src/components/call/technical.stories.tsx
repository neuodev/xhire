import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	type ApplicationId,
	ApplicationIdSchema,
	type Duration,
	InterviewIdSchema,
	route,
	sleep,
	type VoiceSetup,
} from "@xhire/common";
import { useTranslations } from "next-intl";

import type { Drafts, Send } from "@/components/call/autosave";
import { TechnicalCall } from "@/components/call/technical";
import type { JoinAnswer } from "@/server/calls";

/**
 * The technical interview's page, from the moment it opens to the moment the call would open: its
 * steps getting ready (the candidate's repository, the question, the editors, the assistant), with
 * or without a repository to review, a download that fails, an assistant slow to wake, then the
 * lobby with the real camera and microphone, and a join with no seat left. The server is played by
 * the stories: `prepare`, `connect` and `save` wait, then answer, as the real ones would
 * (server/calls.ts, server/code.ts), and the repository's download, a fetch of the page's head
 * route, is answered in the story (fakeHead). A join that opens the call needs LiveKit, so none
 * does here: the room's own stories show it. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Technical",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** How long a container already running takes to answer. */
const WARM: Duration = "1s";

/** How long a container starting cold takes: past the 10 s after which the screen says so. */
const COLD: Duration = "15s";

/**
 * The applications of the stories, each its own, as the browser keeps a downloaded repository in
 * the Cache API by its route: one story's download must not answer another's.
 */
const REVIEWED = ApplicationIdSchema.parse("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60");
const UNREVIEWED = ApplicationIdSchema.parse("4f9c2c1e-7b7a-4a51-9a3e-2d6f0b1c8e11");
const BROKEN = ApplicationIdSchema.parse("9d3a6b2e-5c1f-4e7a-8b0d-3f2e1c4a5b69");
const MISSING = ApplicationIdSchema.parse("2e8f4a1c-6b3d-4f9e-a7c2-5d1b8e3f6a04");

/** The interview the stories hold. */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** The code the editor opens with: TypeScript, nothing written yet. */
const SAVED: Drafts = { language: "typescript", code: {} };

/** A `save` that keeps every change, as the server does while the interview is open. */
const keep: Send = async () => "kept";

/** A `prepare` that wakes the assistant in `duration`. */
function wakeIn(duration: Duration): () => Promise<void> {
	return () => sleep(duration);
}

/** A `connect` that finds no seat left in the round, after a second. */
async function joinFilled(_voice: VoiceSetup): Promise<JoinAnswer> {
	await sleep(WARM);
	return "filled";
}

/**
 * A `connect` that never answers, so a story's join stays in the room, its panes on screen and the
 * agent's disc connecting: as far as a call goes without LiveKit to connect to.
 */
function joinWaiting(_voice: VoiceSetup): Promise<JoinAnswer> {
	return new Promise(() => {});
}

/** The candidate's repository, as GitHub would hand it: a small rate limiter. */
const FILES: { path: string; text: string }[] = [
	{
		path: "README.md",
		text: "# Rate limiter\n\nA token bucket per client, refilled every second.\n",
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

/** Writes a header's text and a file's text as UTF-8 bytes. */
const encoder = new TextEncoder();

/**
 * `bytes` rounded up to whole blocks, zero-padded: 5 bytes → 512; 513 → 1024. Each block is over
 * an ArrayBuffer of its own, which Blob, joining them, takes.
 */
function padToBlocks(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	const padded = new Uint8Array(Math.ceil(bytes.length / BLOCK) * BLOCK);
	padded.set(bytes);
	return padded;
}

/**
 * One file as a tar entry: a header block with its path, its size in octal and its type ("0", a
 * file), which is all @xhire/common's readTarball reads, then its bytes, padded to whole blocks.
 *   "README.md", 64 bytes → header "README.md" … "00000000100" … "0", then one block of bytes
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
 * Answers the page's download of `applicationId`'s repository, its head route, with `answer`, and
 * every other fetch as the browser would, until the story is left: the download's fetch is the
 * browser's own, which a story may stand in for.
 */
function fakeHead(applicationId: ApplicationId, answer: () => Response): () => () => void {
	return () => {
		const real = globalThis.fetch;
		const head = route("cTechnicalHead", { id: applicationId });
		globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
			const asked = input instanceof Request ? input.url : String(input);
			if (new URL(asked, location.origin).pathname === head) return answer();
			return real(input, init);
		};
		return () => {
			globalThis.fetch = real;
		};
	};
}

/** The coding question, as the page renders it beside the editor. */
function Question() {
	return (
		<article className="flex flex-col gap-3 p-4 text-body-md text-body">
			<h2 className="text-title text-ink">Rate limiter</h2>
			<p>
				Write a function that allows at most n requests per client in any window of one second, and
				rejects the rest.
			</p>
		</article>
	);
}

/**
 * The page as the technical interview's route renders it, with the server the story plays: its join
 * waits in the room unless the story hands it another `connect`.
 */
function Page({
	applicationId,
	review,
	prepare,
	connect = joinWaiting,
}: {
	applicationId: ApplicationId;
	review: boolean;
	prepare: () => Promise<void>;
	connect?: (voice: VoiceSetup) => Promise<JoinAnswer>;
}) {
	const t = useTranslations("interviews");
	return (
		<TechnicalCall
			applicationId={applicationId}
			interviewId={INTERVIEW}
			prepare={prepare}
			connect={connect}
			save={keep}
			saved={SAVED}
			question={<Question />}
			images={[]}
			title={t("technical")}
			progress={null}
			review={review}
			back="#"
			userAgent={navigator.userAgent}
		/>
	);
}

/** The assessment review to hold: the repository downloads, then the editors, the assistant, and the lobby. */
export const WithRepository: Story = {
	beforeEach: fakeHead(REVIEWED, gzipRepository),
	render: () => <Page applicationId={REVIEWED} review prepare={wakeIn(WARM)} />,
};

/**
 * The assessment review already over, as on a rejoin after it ended: nothing to download, the call
 * opens at the DSA question once the editors load and the assistant wakes.
 */
export const ReviewOver: Story = {
	render: () => <Page applicationId={UNREVIEWED} review={false} prepare={wakeIn(WARM)} />,
};

/** The repository's download fails: the way to download it again, which fails again. */
export const RepositoryFailed: Story = {
	beforeEach: fakeHead(BROKEN, () => new Response(null, { status: 500 })),
	render: () => <Page applicationId={BROKEN} review prepare={wakeIn(WARM)} />,
};

/**
 * The assessment review to hold, and its repository not found: the interview cannot start, so the
 * screen says so, with the way back to the application, before any lobby.
 */
export const RepositoryMissing: Story = {
	beforeEach: fakeHead(MISSING, () => new Response(null, { status: 404 })),
	render: () => <Page applicationId={MISSING} review prepare={wakeIn(WARM)} />,
};

/** The assistant wakes cold: once the rest is ready, the screen says it can take up to a minute. */
export const AssistantSlow: Story = {
	render: () => <Page applicationId={UNREVIEWED} review={false} prepare={wakeIn(COLD)} />,
};

/**
 * Joining finds no seat left in the round: the room shows for the second the answer takes, then the
 * call is over, with the way back to the application.
 */
export const JoinFilled: Story = {
	render: () => (
		<Page applicationId={UNREVIEWED} review={false} prepare={wakeIn(WARM)} connect={joinFilled} />
	),
};

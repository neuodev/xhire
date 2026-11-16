import { matchesGlob } from "node:path";
import { gunzipSync } from "node:zlib";
import { llm } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import {
	type ApplicationId,
	type BucketName,
	EDITOR_TOPIC,
	HIGHLIGHT_TOPIC,
	INTERVIEW_TOPIC,
	isBinary,
	isSecret,
	numberLine,
	type RepositoryHighlight,
	type RepositoryView,
	RepositoryViewSchema,
	readTarball,
	SUGGESTED_HIGHLIGHT_LINES,
	safe,
	splitLines,
	storage,
} from "@xhire/common";
import { z } from "zod";

import { getObject } from "@/bucket";
import { type LiveCode, showHighlight } from "@/interview/code";
import { safeTell } from "@/interview/tools";

/**
 * The candidate's repository as the agent reads it in the assessment review: downloaded once, before
 * the session starts, and kept in memory, so nothing is fetched during the call. It holds the files
 * whose text may reach the model: never a binary file, or one that looks like a committed secret.
 */

/**
 * The largest file kept, in bytes: 1,000,000. Past it a file is generated, and searching it during the
 * call could hold up the process that speaks. Sonnet's anchors are never in one: it reads at most
 * 50,000 bytes of a file.
 */
const MAX_FILE_BYTES = 1_000_000;

/** A folder a shallow tree stops at: two levels down, the rest for the tools to find. */
const TREE_DEPTH = 2;

/** One line of a file that holds what was searched for. */
export type SearchMatch = { path: string; line: number; text: string };

/** Lines of a file, as the tools take them. */
const LinesInput = z.strictObject({
	path: z.string().min(1).describe("The file, from the repository's root."),
	start: z.number().int().min(1).describe("First line, counted from 1."),
	end: z.number().int().min(1).describe("Last line. Same as start for one line."),
});

/** The repository's text files, each split into the lines the editor numbers. */
export class Repository {
	private constructor(
		/** Each file's lines, by path. */
		private readonly files: ReadonlyMap<string, readonly string[]>,
	) {}

	/**
	 * The repository in a gzipped tarball, its binary files, likely secrets and files over
	 * MAX_FILE_BYTES left out: a call's editor shows them, but the model never reads them.
	 */
	static readFromTarball(tarball: Uint8Array): Repository {
		const files = readTarball(new Uint8Array(gunzipSync(tarball))).filter(
			({ path, bytes }) => !isSecret(path) && !isBinary(bytes) && bytes.length <= MAX_FILE_BYTES,
		);
		const decoder = new TextDecoder();
		return new Repository(
			new Map(files.map(({ path, bytes }) => [path, splitLines(decoder.decode(bytes))])),
		);
	}

	/** Every path the model may read, sorted: what it names a file by. */
	listPaths(): string[] {
		return [...this.files.keys()].toSorted();
	}

	/** Whether the model may read the file. */
	hasFile(path: string): boolean {
		return this.files.has(path);
	}

	/** How many lines the file has; null when it holds no such file. */
	countLines(path: string): number | null {
		return this.files.get(path)?.length ?? null;
	}

	/**
	 * The repository's top two levels, for the prompt: files by path, deeper folders with how many files
	 * they hold, so a large repository's prompt stays small and the tools find the rest:
	 *   a.ts, src/b.ts, src/api/c.ts, src/api/d.ts → ["a.ts", "src/api/ (2 files)", "src/b.ts"]
	 */
	listShallowTree(): string[] {
		const paths = this.listPaths();
		const shallow = paths.filter((path) => path.split("/").length <= TREE_DEPTH);
		/** Each deep file's folder, as many times as it holds files: ["src/api/", "src/api/"]. */
		const deep = paths
			.filter((path) => path.split("/").length > TREE_DEPTH)
			.map((path) => `${path.split("/").slice(0, TREE_DEPTH).join("/")}/`);
		const folders = [...new Set(deep)].map((folder) => {
			const count = deep.filter((held) => held === folder).length;
			return `${folder} (${count} ${count === 1 ? "file" : "files"})`;
		});
		return [...shallow, ...folders].toSorted();
	}

	/**
	 * What a folder holds, its folders first, each kind sorted; null when it holds nothing the model
	 * may read. "" or "." is the root:
	 *   "src" → ["api/", "b.ts"];  "src/" → the same;  "gone" → null
	 */
	listDirectory(path: string): string[] | null {
		const folder = path.replace(/^\.?\/?$/u, "").replace(/\/+$/u, "");
		const prefix = folder === "" ? "" : `${folder}/`;
		const entries = this.listPaths()
			.filter((file) => file.startsWith(prefix))
			.map((file) => file.slice(prefix.length));
		if (entries.length === 0) return null;
		const folders = entries
			.filter((entry) => entry.includes("/"))
			.map((entry) => `${entry.slice(0, entry.indexOf("/"))}/`);
		const names = entries.filter((entry) => !entry.includes("/"));
		return [...new Set(folders), ...names];
	}

	/** The paths matching a glob, sorted: "**\/*limiter*" → ["src/limiter.ts"]. */
	findFiles(pattern: string): string[] {
		return this.listPaths().filter((path) => matchesGlob(path, pattern));
	}

	/**
	 * The lines holding `text`, ignoring case, at most `limit`, in a folder if one is named. Plain text,
	 * never a regular expression: the model's pattern can be steered by what the candidate says, and
	 * Node cannot time one out, so a bad one could stop the process that speaks.
	 *   "REFILL" → [{ path: "src/limiter.ts", line: 1, text: "function refill() {" }]
	 */
	searchText({
		text,
		folder,
		limit,
	}: {
		text: string;
		folder: string | null;
		limit: number;
	}): SearchMatch[] {
		const wanted = text.toLowerCase();
		const prefix = folder === null ? "" : `${folder.replace(/\/+$/u, "")}/`;
		const matches: SearchMatch[] = [];
		const sorted = [...this.files].toSorted(([a], [b]) => a.localeCompare(b, "en"));
		for (const [path, lines] of sorted) {
			if (!path.startsWith(prefix)) continue;
			for (const [index, line] of lines.entries()) {
				if (!line.toLowerCase().includes(wanted)) continue;
				matches.push({ path, line: index + 1, text: line });
				if (matches.length === limit) return matches;
			}
		}
		return matches;
	}

	/**
	 * The file's lines, numbered as the editor numbers them; null when it has no such lines:
	 *   ("a.ts", 2, 3) → "   2 | b\n   3 | c"
	 *   ("a.ts", 3, 2), or past its last line, or a file it does not hold → null
	 */
	readNumberedLines({ path, start, end }: RepositoryHighlight): string | null {
		const lines = this.files.get(path);
		if (lines === undefined || start > end || end > lines.length) return null;
		return lines
			.slice(start - 1, end)
			.map((line, index) => numberLine(start + index, line))
			.join("\n");
	}

	/** Throws for the model to read when the lines are not there. */
	checkLines(lines: RepositoryHighlight): void {
		if (!this.hasFile(lines.path))
			throw new llm.ToolError(
				`${lines.path} is not in the repository: find it with find-files or list-directory.`,
			);
		if (this.readNumberedLines(lines) === null)
			throw new llm.ToolError(
				`Invalid lines of ${lines.path}: use lines it has, with start no later than end.`,
			);
	}
}

/**
 * The application's repository, read from `bucket`, its deployment's; null when its archive holds
 * none.
 */
export async function loadRepository({
	applicationId,
	bucket,
}: {
	applicationId: ApplicationId;
	bucket: BucketName;
}): Promise<Repository | null> {
	const key = storage.applications.assessment.head(applicationId);
	const tarball = await getObject({ key, bucket });
	if (tarball === null) return null;
	return Repository.readFromTarball(tarball);
}

/** Whether the review still goes on, which every call of a tool here reads when it runs. */
export type ReviewState = { over: boolean };

/**
 * The one tool the model selects lines with, in either half: of a file of the repository during the
 * review (`path`), of the candidate's code after it (`path` null). It answers without waiting for the
 * send, as buildHighlightCodeTool's does, so the model's next words are not held up.
 *
 *   review, { path: "a.ts", start: 1, end: 3 } → { path: "a.ts", start: 1, end: 3 } goes to the call
 *   coding, { path: null, start: 7, end: 8 }   → { start: 7, end: 8, version } goes to the call, in
 *                                                the version of the code the model was last given
 *   review, { path: null, … }                  → an error to read: name the file
 *   either, 41 lines                           → shown: the 40 suggested is only guidance
 */
export function buildHighlightInEitherHalfTool({
	repository,
	code,
	room,
	review,
}: {
	repository: Repository;
	code: LiveCode;
	room: Room;
	review: ReviewState;
}) {
	return llm.tool({
		name: "highlight-code",
		description: `Select lines on the candidate's screen, with your cursor: of a file of their repository during the assessment review, of their own code after it. Keep to about ${SUGGESTED_HIGHLIGHT_LINES} lines, so they fit their screen.`,
		parameters: LinesInput.extend({
			path: z
				.string()
				.min(1)
				.nullable()
				.describe(
					"During the assessment review, the file, from the repository's root. After it, null, for the candidate's own code.",
				),
		}),
		execute: async ({ path, start, end }) => {
			if (review.over) return showHighlight(room, code.highlight({ start, end }));
			if (path === null)
				throw new llm.ToolError("The assessment review is on: name the file to highlight.");
			repository.checkLines({ path, start, end });
			void safeTell(room, { topic: HIGHLIGHT_TOPIC, message: { path, start, end } });
			return { shown: true };
		},
	});
}

/**
 * The tool that ends the review and moves the call on to the coding question: refused while a
 * question is unfinished, which the model reads and acts on.
 */
export function buildEndReviewTool({
	room,
	review,
	countUnfinished,
}: {
	room: Room;
	review: ReviewState;
	countUnfinished: () => Promise<number>;
}) {
	return llm.tool({
		name: "end-assessment-review",
		description:
			"End the assessment review once every question is done or skipped, which moves the candidate's screen to the coding question. Returns that it ended, or why it refused.",
		execute: async () => {
			const unfinished = await countUnfinished();
			if (unfinished > 0)
				return {
					refused: `${unfinished} questions are not done or skipped: finish or skip each, then end the review.`,
				};
			review.over = true;
			await safeTell(room, {
				topic: INTERVIEW_TOPIC,
				message: { kind: "assessment-review-ended" },
			});
			return { ended: true };
		},
	});
}

/** One place the candidate went, and when, as the call's record keeps it. */
type EditorMove = RepositoryView & { at: number };

/**
 * What the candidate is looking at, as the model reads it before each reply; null before they moved.
 * References alone, as a repository's text could close the context's tag:
 *
 *   src/limiter.ts, 30–58 in view, 42–44 selected
 *   → "Editor: src/limiter.ts, lines 30-58 in view, 42-44 selected."
 */
export function describeView(view: RepositoryView | null): string | null {
	if (view === null) return null;
	const selected =
		view.selection === null ? "" : `, ${view.selection.start}-${view.selection.end} selected`;
	return `Editor: ${view.path}, lines ${view.view.start}-${view.view.end} in view${selected}.`;
}

/**
 * Keeps the latest of what the page says the candidate is looking at (EDITOR_TOPIC), and records each
 * move for whoever judges the call. A message that does not parse, or names a file the repository does
 * not hold, is dropped, as its path goes into the model's context.
 */
export function watchEditor({
	room,
	repository,
	record,
}: {
	room: Room;
	repository: Repository;
	record: (moves: readonly EditorMove[]) => void;
}): { readLatest: () => RepositoryView | null } {
	const moves: EditorMove[] = [];
	let latest: RepositoryView | null = null;
	room.registerTextStreamHandler(EDITOR_TOPIC, async (reader) => {
		const read = await safe(async () =>
			RepositoryViewSchema.parse(JSON.parse(await reader.readAll())),
		);
		if (read.errored()) return;
		const view = read.unwrap();
		if (!repository.hasFile(view.path)) return;
		latest = view;
		moves.push({ ...view, at: Date.now() });
		record(moves);
	});
	return { readLatest: () => latest };
}

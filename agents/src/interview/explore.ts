import { llm } from "@livekit/agents";
import { z } from "zod";

import type { Repository, SearchMatch } from "@/interview/repository";

/**
 * The tools the model explores the candidate's repository with, as an agent inside an IDE does:
 * read a file, list a folder, find files by name, and search their text. All of them read what is in
 * memory, with no network call, and show nothing on the candidate's screen. Each caps what it returns,
 * so one call cannot fill the conversation of a call that is spoken.
 */

/** The most lines read-file returns at once. */
const MAX_READ_LINES = 120;

/** The most entries list-directory returns. */
const MAX_DIRECTORY_ENTRIES = 200;

/** The most paths find-files returns. */
const MAX_FOUND_FILES = 100;

/** The most matches search-code returns. */
const MAX_SEARCH_MATCHES = 50;

/** How much of a matching line search-code returns, in characters: a minified file's is one long line. */
const MAX_MATCH_CHARACTERS = 200;

/**
 * A list as the model reads it, saying when it was cut, so it narrows what it asks for:
 *   3 of limit 2 → "a\nb\n(1 more: narrow this down)"
 */
function formatCappedList(items: readonly string[], limit: number): string {
	const shown = items.slice(0, limit).join("\n");
	if (items.length <= limit) return shown;
	return `${shown}\n(${items.length - limit} more: narrow this down)`;
}

/** The tool that reads a file, or a range of its lines. */
export function buildReadFileTool(repository: Repository) {
	return llm.tool({
		name: "read-file",
		description: `Read a file of the candidate's repository, at most ${MAX_READ_LINES} lines at once, silently. Returns its numbered lines, and how many it has.`,
		parameters: z.strictObject({
			path: z.string().min(1).describe("The file, from the repository's root."),
			start: z.number().int().min(1).nullable().describe("First line, counted from 1; null for 1."),
			end: z
				.number()
				.int()
				.min(1)
				.nullable()
				.describe(`Last line; null for as far as ${MAX_READ_LINES} lines reach.`),
		}),
		execute: async ({ path, start, end }) => {
			const total = repository.countLines(path);
			if (total === null)
				throw new llm.ToolError(
					`${path} is not in the repository: find it with find-files or list-directory.`,
				);
			if (total === 0) return `${path} is empty.`;
			const first = start ?? 1;
			const last = end ?? Math.min(first + MAX_READ_LINES - 1, total);
			if (last - first + 1 > MAX_READ_LINES)
				throw new llm.ToolError(`Read at most ${MAX_READ_LINES} lines at once.`);
			repository.checkLines({ path, start: first, end: last });
			const lines = repository.readNumberedLines({ path, start: first, end: last });
			return `${path}, lines ${first}-${last} of ${total}\n${lines}`;
		},
	});
}

/** The tool that lists a folder. */
export function buildListDirectoryTool(repository: Repository) {
	return llm.tool({
		name: "list-directory",
		description:
			"List what a folder of the candidate's repository holds, silently: its folders, ending in /, then its files.",
		parameters: z.strictObject({
			path: z.string().describe('The folder, from the repository\'s root; "." for the root.'),
		}),
		execute: async ({ path }) => {
			const entries = repository.listDirectory(path);
			if (entries === null) throw new llm.ToolError(`${path} is not a folder of the repository.`);
			return formatCappedList(entries, MAX_DIRECTORY_ENTRIES);
		},
	});
}

/** The tool that finds files by name. */
export function buildFindFilesTool(repository: Repository) {
	return llm.tool({
		name: "find-files",
		description:
			"Find files of the candidate's repository by a glob on their path, silently, such as **/*limiter* or src/**/*.test.ts.",
		parameters: z.strictObject({
			pattern: z.string().min(1).describe("The glob, from the repository's root."),
		}),
		execute: async ({ pattern }) => {
			const paths = repository.findFiles(pattern);
			if (paths.length === 0) return `No file matches ${pattern}.`;
			return formatCappedList(paths, MAX_FOUND_FILES);
		},
	});
}

/** One match as the model reads it, a long line cut: "src/a.ts:1: function refill() {". */
function formatMatch({ path, line, text }: SearchMatch): string {
	return `${path}:${line}: ${text.trim().slice(0, MAX_MATCH_CHARACTERS)}`;
}

/** The tool that searches the files' text. */
export function buildSearchCodeTool(repository: Repository) {
	return llm.tool({
		name: "search-code",
		description:
			"Search the text of the candidate's repository, silently, ignoring case. The text is matched as written, never as a regular expression. Returns each line that holds it, with its path and number.",
		parameters: z.strictObject({
			text: z.string().min(1).describe("The text to find, as written."),
			path: z.string().min(1).nullable().describe("The folder to search in; null for everywhere."),
		}),
		execute: async ({ text, path }) => {
			/** One past the limit, so the model hears there are more, without counting them all. */
			const limit = MAX_SEARCH_MATCHES + 1;
			const matches = repository.searchText({ text, folder: path, limit });
			if (matches.length === 0) return `No line holds ${text}.`;
			const shown = matches.slice(0, MAX_SEARCH_MATCHES).map(formatMatch).join("\n");
			if (matches.length < limit) return shown;
			return `${shown}\n(more than ${MAX_SEARCH_MATCHES}: narrow this down)`;
		},
	});
}

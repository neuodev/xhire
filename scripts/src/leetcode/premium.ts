/**
 * Fetches LeetCode's premium questions into tmp/leetcode/raw/<slug>/, in the same files as scrape.
 * LeetCode lists them but hides their content, so it comes from GitHub, as officialSolution:
 *
 * - doocs/leetcode (CC BY-SA 4.0): the statement, and a write-up with code in several languages;
 *   the templates from its own scrape of LeetCode (solution/result.json), which has every
 *   question's, as leetcode.cn shows them.
 * - kamyu104/LeetCode-Solutions (MIT): C++ and Python code, where doocs has only an empty template.
 *
 * - Calls LeetCode's and GitHub's APIs and downloads images; writes only to tmp/leetcode/raw.
 * - Skips questions saved with a solution. One saved without gets its question.json rewritten
 *   once a source has a solution, keeping its statement.
 * - Leaves out, with a warning, questions no source has yet.
 * - Saves templates.json once, as scrape does, downloading doocs' scrape only when one is missing.
 *
 * Usage: pnpm scripts leetcode:premium
 */
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { github, leetcode } from "@xhire/api";
import { chunk, filter, flatMap, isEmpty, isNonNull, map, pipe } from "remeda";
import { z } from "zod";

import {
	FETCHED,
	findImageLinks,
	IMAGES,
	ImagesSchema,
	PLAYGROUNDS,
	QUESTION,
	type Question,
	QuestionSchema,
	readOriginal,
	TEMPLATES,
	withoutTemplates,
} from "@/leetcode/copy";
import { downloadImages } from "@/leetcode/images";
import { read, save } from "@/lib/files";
import { retry } from "@/lib/retry";
import { mapInSequence } from "@/lib/sequence";

/** Questions per page of LeetCode's list: the most it answers one with. */
const PAGE_SIZE = 100;

/** How many questions are fetched at once. */
const PARALLEL_QUESTIONS = 8;

/** The repository with a write-up of every problem, statement included. */
const DOOCS = { owner: "doocs", repo: "leetcode", branch: "main" };

/** The repository with code for nearly every problem, premium ones included. */
const KAMYU = { owner: "kamyu104", repo: "LeetCode-Solutions", branch: "master" };

/** doocs' scrape of LeetCode, in its repository: every question, its templates among its fields. */
const DOOCS_DATA = "solution/result.json";

/**
 * A question in DOOCS_DATA, as doocs' solution/main.py writes it. We read only its slug and
 * templates; every field is declared, so a change to its shape fails loudly.
 */
const DoocsQuestionSchema = z.strictObject({
	question_id: z.string(),
	frontend_question_id: z.string(),
	question_title_slug: z.string(),
	category: z.string(),
	sub_folder: z.string(),
	paid_only: z.boolean(),
	paid_only_cn: z.boolean(),
	title_en: z.string(),
	title_cn: z.string(),
	url_en: z.string(),
	url_cn: z.string(),
	relative_path_en: z.string(),
	relative_path_cn: z.string(),
	content_en: z.string(),
	content_cn: z.string(),
	tags_en: z.array(z.string()),
	tags_cn: z.array(z.string()),
	difficulty_en: z.string(),
	difficulty_cn: z.string(),
	md_table_row_en: z.array(z.string()),
	md_table_row_cn: z.array(z.string()),
	/** As LeetCode's GraphQL answers them, under its own names. */
	code_snippets: z.array(
		z.strictObject({
			__typename: z.literal("CodeSnippetNode"),
			lang: z.string(),
			langSlug: z.string(),
			code: z.string(),
		}),
	),
});

/**
 * A doocs write-up in English, the problem's number captured:
 * `solution/0200-0299/0252.Meeting Rooms/README_EN.md` is #252.
 */
const DOOCS_README = /^solution\/[^/]+\/(\d+)\.[^/]+\/README_EN\.md$/;

/** Where doocs serves its images from, the image's path in the repository captured. */
const DOOCS_CDN = /^https:\/\/fastly\.jsdelivr\.net\/gh\/doocs\/leetcode@main\/(.+)$/;

/** A doocs write-up's statement: what lies between these markers. */
const DESCRIPTION = { start: "<!-- description:start -->", end: "<!-- description:end -->" };

/** The heading of a doocs write-up's solutions, which run to its end. */
const SOLUTIONS = "## Solutions";

/** An HTML comment: doocs marks each part of a write-up with one, `<!-- tabs:start -->`. */
const COMMENT = /<!--[\s\S]*?-->/g;

/** Three or more line breaks in a row, left where comments were taken out. */
const BLANK_LINES = /\n{3,}/g;

/** A Markdown code block, its code captured. */
const CODE_BLOCK = /```[^\n]*\n([\s\S]*?)```/g;

/**
 * kamyu's code per language, in the order shown: its folder and extension, our heading, and the
 * code block's language. `C++/meeting-rooms.cpp` is Meeting Rooms in C++.
 */
const KAMYU_LANGUAGES = [
	{ folder: "C++", extension: "cpp", heading: "C++", fence: "cpp" },
	{ folder: "Python", extension: "py", heading: "Python", fence: "python" },
	{ folder: "TypeScript", extension: "ts", heading: "TypeScript", fence: "ts" },
	{ folder: "MySQL", extension: "sql", heading: "MySQL", fence: "sql" },
];

/** The files of both repositories, read once. */
type Sources = {
	/** Each doocs write-up's path, by problem number: `252` → `solution/…/README_EN.md`. */
	readmeByNumber: Map<string, string>;
	/** Every file kamyu has. */
	kamyuFiles: Set<string>;
};

/** A doocs write-up, read: its statement, and its solution when it has code. */
type Writeup = {
	/** The problem's statement, in HTML; null when the write-up marks none. */
	statement: string | null;
	/** Its solutions, in Markdown; null when they have no code yet. */
	solution: string | null;
	/** Where it is in doocs: solution/0200-0299/0252.Meeting Rooms/README_EN.md. */
	path: string;
};

/** Every premium question, from the page at `skip` on, a page after another. */
async function listPremium(skip: number): Promise<leetcode.QuestionSummary[]> {
	const page = await retry(() =>
		leetcode.listQuestions({ skip, pageSize: PAGE_SIZE, access: "premium" }),
	);
	if (page.next === null) return page.questions;
	return [...page.questions, ...(await listPremium(page.next))];
}

/** Every question's templates in DOOCS_DATA, by slug, in LeetCode's names for their languages. */
async function fetchDoocsTemplates(): Promise<Map<string, leetcode.Template[]>> {
	const text = await retry(() => github.readFile({ ...DOOCS, path: DOOCS_DATA }));
	const questions = z.array(DoocsQuestionSchema).parse(JSON.parse(text));
	return new Map(
		map(questions, (question): [string, leetcode.Template[]] => [
			question.question_title_slug,
			map(question.code_snippets, (snippet) => ({
				language: snippet.langSlug,
				code: snippet.code,
			})),
		]),
	);
}

/** Lists both repositories' files. */
async function listSources(): Promise<Sources> {
	const [doocs, kamyu] = await Promise.all([
		retry(() => github.listFiles(DOOCS)),
		retry(() => github.listFiles(KAMYU)),
	]);

	/** Each write-up under its problem's number, its zeros dropped: `0252.Meeting Rooms` → `252`. */
	const readmes = flatMap(doocs, (file): [string, string][] => {
		const number = file.match(DOOCS_README)?.at(1);
		if (number === undefined) return [];
		return [[String(Number(number)), file]];
	});
	return { readmeByNumber: new Map(readmes), kamyuFiles: new Set(kamyu) };
}

/**
 * The text without HTML comments or the blank lines they leave, trimmed:
 *   "<!-- tabs:start -->\n\n\n### Python\n" → "### Python"
 */
function stripComments(text: string): string {
	return text.replace(COMMENT, "").replace(BLANK_LINES, "\n\n").trim();
}

/** Whether the Markdown holds code: a code block with more than blanks in it. */
function hasCode(markdown: string): boolean {
	return Array.from(markdown.matchAll(CODE_BLOCK)).some(([, code]) => code.trim() !== "");
}

/** The solutions of a doocs write-up, tidied; null when they have no code yet. */
function readDoocsSolution(solutions: string): string | null {
	const body = stripComments(solutions);
	if (!hasCode(body)) return null;
	return `${body}\n`;
}

/**
 * What lies between the markers in the text; null when it has no start marker. With no end marker,
 * all after the start:
 *   "a <!-- description:start -->Given…<!-- description:end --> b" → "Given…"
 */
function readBetween(text: string, markers: { start: string; end: string }): string | null {
	const [, afterStart] = text.split(markers.start);
	if (afterStart === undefined) return null;
	const [between] = afterStart.split(markers.end);
	return between;
}

/** The doocs write-up at the path, read into its statement and solution. */
async function fetchWriteup(file: string): Promise<Writeup> {
	const markdown = await retry(() => github.readFile({ ...DOOCS, path: file }));
	const description = readBetween(markdown, DESCRIPTION);
	const [, solutions] = markdown.split(SOLUTIONS);
	return {
		statement: description === null ? null : stripComments(description),
		solution: solutions === undefined ? null : readDoocsSolution(solutions),
		path: file,
	};
}

/**
 * kamyu's code for the question, a block per language; null when kamyu has none:
 *   meeting-rooms, with C++/meeting-rooms.cpp only → "#### C++\n\n```cpp\n…\n```\n"
 */
async function fetchKamyuSolution(slug: string, kamyuFiles: Set<string>): Promise<string | null> {
	const found = pipe(
		KAMYU_LANGUAGES,
		map((language) => ({ ...language, path: `${language.folder}/${slug}.${language.extension}` })),
		filter((language) => kamyuFiles.has(language.path)),
	);
	if (isEmpty(found)) return null;
	const blocks = await Promise.all(
		map(found, async (language) => {
			const code = (await retry(() => github.readFile({ ...KAMYU, path: language.path }))).trim();
			return `#### ${language.heading}\n\n\`\`\`${language.fence}\n${code}\n\`\`\``;
		}),
	);
	return `${blocks.join("\n\n")}\n`;
}

/** Whether the question has a solution with something in it. */
function isSolved(question: Question): boolean {
	const official = question.officialSolution;
	if (official !== null && readOriginal(official).trim() !== "") return true;
	return question.communitySolutions.some((each) => readOriginal(each.content).trim() !== "");
}

/**
 * Where a link points: an image doocs serves from its CDN straight at GitHub, which answers when
 * the CDN does not; a relative one beside the doocs write-up, if any, else nowhere.
 *   https://fastly.jsdelivr.net/gh/doocs/leetcode@main/solution/a.png → GitHub's raw solution/a.png
 *   ./images/a.png, beside solution/…/README_EN.md → GitHub's raw solution/…/images/a.png
 *   ./images/a.png, with no write-up → null
 */
function resolveLink(link: string, writeup: string | null): URL | null {
	const cdn = link.match(DOOCS_CDN)?.at(1);
	if (cdn !== undefined) return new URL(github.buildRawUrl({ ...DOOCS, path: decodeURI(cdn) }));
	if (writeup === null) return URL.parse(link);
	return URL.parse(link, github.buildRawUrl({ ...DOOCS, path: writeup }));
}

/** The question as saved before; null when it has not been. */
async function readSaved(file: string): Promise<Question | null> {
	if (!existsSync(file)) return null;
	return read(file, QuestionSchema);
}

/** The question's doocs write-up; null when doocs has none for its number. */
async function findWriteup(id: string, sources: Sources): Promise<Writeup | null> {
	const readme = sources.readmeByNumber.get(id);
	if (readme === undefined) return null;
	return fetchWriteup(readme);
}

/** The statement saved before, else doocs'; null when neither has one. */
function pickStatement(
	saved: Question | null,
	writeup: Writeup | null,
): Question["statement"] | null {
	if (saved !== null) return saved.statement;
	if (writeup === null) return null;
	return writeup.statement;
}

/** doocs' solution when it has code, else kamyu's; null when neither has one. */
async function findSolution({
	slug,
	writeup,
	sources,
}: {
	slug: string;
	writeup: Writeup | null;
	sources: Sources;
}): Promise<string | null> {
	if (writeup !== null && writeup.solution !== null) return writeup.solution;
	return fetchKamyuSolution(slug, sources.kamyuFiles);
}

/** images.json as saved before, each link's file; none before it is. */
async function readImages(file: string): Promise<Record<string, string | null>> {
	if (!existsSync(file)) return {};
	return read(file, ImagesSchema);
}

/**
 * Downloads the images the texts show that images.json has no entry for yet, and saves it with
 * theirs added.
 */
async function saveImages({
	slug,
	texts,
	writeup,
}: {
	slug: string;
	texts: string[];
	writeup: Writeup | null;
}): Promise<void> {
	const file = path.join(FETCHED, slug, IMAGES);
	const fileByLink = await readImages(file);
	const pending = filter(findImageLinks(texts), (link) => !(link in fileByLink));
	const readme = writeup === null ? null : writeup.path;
	const downloaded = await downloadImages({
		slug,
		links: pending,
		resolve: (link) => resolveLink(link, readme),
	});
	await save(file, { ...fileByLink, ...downloaded });
}

/**
 * Fetches the question, or the solution it still lacks, and saves it with its images; question.json
 * last, so a run that stops halfway leaves it to be fetched again.
 */
async function fetchPremium(summary: leetcode.QuestionSummary, sources: Sources): Promise<void> {
	const slug = summary.slug;
	const file = path.join(FETCHED, slug, QUESTION);
	const saved = await readSaved(file);
	if (saved !== null && isSolved(saved)) return;

	/** Its statement and solution, from where they are; a warning when there is nothing to save. */
	const writeup = await findWriteup(summary.id, sources);
	const statement = pickStatement(saved, writeup);
	if (statement === null || statement === "") {
		console.warn(`${slug}: no statement anywhere yet`);
		return;
	}
	const solution = await findSolution({ slug, writeup, sources });
	if (saved !== null && solution === null) {
		console.warn(`${slug}: still no solution`);
		return;
	}
	if (solution === null) console.warn(`${slug}: no solution anywhere yet`);

	/** Its images and an empty playgrounds.json, then question.json. */
	await mkdir(path.dirname(file), { recursive: true });
	const texts = filter([readOriginal(statement), solution], isNonNull);
	await saveImages({ slug, texts, writeup });
	const playgrounds = path.join(FETCHED, slug, PLAYGROUNDS);
	if (!existsSync(playgrounds)) await save(playgrounds, {});
	const question = { ...summary, statement, officialSolution: solution, communitySolutions: [] };
	await save(file, QuestionSchema.parse(question));
	console.log(`${saved === null ? "fetched" : "solved"} ${slug}`);
}

/** Saves the question's templates; none, with a warning, when doocs does not have it. */
async function saveTemplates(
	slug: string,
	templates: leetcode.Template[] | undefined,
): Promise<void> {
	const file = path.join(FETCHED, slug, TEMPLATES);
	if (templates !== undefined) return save(file, templates);
	console.warn(`${slug}: no templates in doocs`);
	await save(file, []);
}

/**
 * Saves the templates of the saved questions without them, from doocs' scrape, downloaded only
 * when one lacks them.
 */
async function fetchTemplates(slugs: string[]): Promise<void> {
	const missing = withoutTemplates(slugs);
	if (isEmpty(missing)) return;
	const templatesBySlug = await fetchDoocsTemplates();
	await Promise.all(map(missing, (slug) => saveTemplates(slug, templatesBySlug.get(slug))));
}

/** Both repositories' files, and every premium question, from the first page. */
const [sources, premium] = await Promise.all([listSources(), listPremium(0)]);

/** Each question fetched, PARALLEL_QUESTIONS at a time, then the templates they lack. */
await mapInSequence(chunk(premium, PARALLEL_QUESTIONS), (group) =>
	Promise.all(map(group, (summary) => fetchPremium(summary, sources))),
);
await fetchTemplates(map(premium, (summary) => summary.slug));
console.log(`checked ${premium.length} premium questions`);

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
import { batch } from "@xhire/common";
import { z } from "zod";

import {
	FETCHED,
	IMAGE,
	IMAGES,
	ImagesSchema,
	original,
	PLAYGROUNDS,
	QUESTION,
	type Question,
	QuestionSchema,
	TEMPLATES,
} from "@/leetcode/copy";
import { downloadImages } from "@/leetcode/images";
import { read, save } from "@/lib/files";
import { retrying } from "@/lib/retry";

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
	doocs: Map<string, string>;
	/** Every file kamyu has. */
	kamyu: Set<string>;
};

/** A doocs write-up, read: its statement, and its solution when it has code. */
type Writeup = { statement: string | null; solution: string | null; path: string };

/** Every premium question, from the page at `skip` on. */
async function premiumQuestions(skip = 0): Promise<leetcode.QuestionSummary[]> {
	const { questions, next } = await retrying(() =>
		leetcode.list({ skip, pageSize: PAGE_SIZE, access: "premium" }),
	);
	if (next === null) return questions;
	return [...questions, ...(await premiumQuestions(next))];
}

/** Every question's templates in DOOCS_DATA, by slug, in LeetCode's names for their languages. */
async function doocsTemplates(): Promise<Map<string, leetcode.Template[]>> {
	const text = await retrying(() => github.file({ ...DOOCS, path: DOOCS_DATA }));
	const questions = z.array(DoocsQuestionSchema).parse(JSON.parse(text));
	return new Map(
		questions.map((question) => [
			question.question_title_slug,
			question.code_snippets.map(({ langSlug, code }) => ({ language: langSlug, code })),
		]),
	);
}

/** Lists both repositories' files. */
async function sources(): Promise<Sources> {
	const [doocs, kamyu] = await Promise.all([
		retrying(() => github.files(DOOCS)),
		retrying(() => github.files(KAMYU)),
	]);

	/** Each write-up under its problem's number, its zeros dropped: `0252.Meeting Rooms` → `252`. */
	const readmes = doocs.flatMap((file): [string, string][] => {
		const number = file.match(DOOCS_README)?.at(1);
		return number === undefined ? [] : [[String(Number(number)), file]];
	});
	return { doocs: new Map(readmes), kamyu: new Set(kamyu) };
}

/** The text without HTML comments or the blank lines they leave, trimmed. */
function tidy(text: string): string {
	return text.replace(COMMENT, "").replace(BLANK_LINES, "\n\n").trim();
}

/** Whether the Markdown holds code: a code block with more than blanks in it. */
function hasCode(markdown: string): boolean {
	return [...markdown.matchAll(CODE_BLOCK)].some(([, code]) => code?.trim());
}

/** The solutions of a doocs write-up; null when it has no code yet. */
function doocsSolution(solutions: string): string | null {
	const body = tidy(solutions);
	if (!hasCode(body)) return null;
	return `${body}\n`;
}

/** The doocs write-up at the path, read into its statement and solution. */
async function writeup(file: string): Promise<Writeup> {
	const markdown = await retrying(() => github.file({ ...DOOCS, path: file }));
	const [, afterStart] = markdown.split(DESCRIPTION.start);
	const [description] = afterStart?.split(DESCRIPTION.end) ?? [];
	const [, solutions] = markdown.split(SOLUTIONS);
	return {
		statement: description === undefined ? null : tidy(description),
		solution: solutions === undefined ? null : doocsSolution(solutions),
		path: file,
	};
}

/** kamyu's code for the question, a block per language; null when kamyu has none. */
async function kamyuSolution(slug: string, kamyu: Set<string>): Promise<string | null> {
	const found = KAMYU_LANGUAGES.map((language) => ({
		...language,
		path: `${language.folder}/${slug}.${language.extension}`,
	})).filter(({ path }) => kamyu.has(path));
	if (found.length === 0) return null;
	const blocks = await Promise.all(
		found.map(async ({ path, heading, fence }) => {
			const code = (await retrying(() => github.file({ ...KAMYU, path }))).trim();
			return `#### ${heading}\n\n\`\`\`${fence}\n${code}\n\`\`\``;
		}),
	);
	return `${blocks.join("\n\n")}\n`;
}

/** Whether the question has a solution with something in it. */
function solved(question: Question): boolean {
	if (question.officialSolution !== null && original(question.officialSolution).trim()) return true;
	return question.communitySolutions.some(({ content }) => original(content).trim());
}

/**
 * Where a link points: an image doocs serves from its CDN straight at GitHub, which answers when
 * the CDN does not; a relative one beside the doocs write-up, if any, else nowhere.
 */
function resolve(link: string, writeupFile: string | null): URL | null {
	const cdn = link.match(DOOCS_CDN)?.at(1);
	if (cdn !== undefined) return new URL(github.rawUrl({ ...DOOCS, path: decodeURI(cdn) }));
	if (writeupFile === null) return URL.parse(link);
	return URL.parse(link, github.rawUrl({ ...DOOCS, path: writeupFile }));
}

/** Every image link in the texts, once each. */
function links(texts: string[]): string[] {
	return [...new Set(texts.flatMap((text) => [...text.matchAll(IMAGE)].map(([, , link]) => link)))];
}

/**
 * Fetches the question, or the solution it still lacks, and saves it with its images; question.json
 * last, so a run that stops halfway leaves it to be fetched again.
 */
async function fetchPremium(summary: leetcode.QuestionSummary, { doocs, kamyu }: Sources) {
	const { id, slug } = summary;
	const file = path.join(FETCHED, slug, QUESTION);
	const saved = existsSync(file) ? await read(file, QuestionSchema) : null;
	if (saved !== null && solved(saved)) return;

	const readme = doocs.get(id);
	const doocsWriteup = readme === undefined ? null : await writeup(readme);
	const statement = saved?.statement ?? doocsWriteup?.statement;
	if (!statement) return console.warn(`${slug}: no statement anywhere yet`);
	const solution = doocsWriteup?.solution ?? (await kamyuSolution(slug, kamyu));
	if (saved !== null && solution === null) return console.warn(`${slug}: still no solution`);
	if (solution === null) console.warn(`${slug}: no solution anywhere yet`);

	const folder = path.dirname(file);
	await mkdir(folder, { recursive: true });
	const imagesFile = path.join(folder, IMAGES);
	const images = existsSync(imagesFile) ? await read(imagesFile, ImagesSchema) : {};
	const pending = links([original(statement), solution ?? ""]).filter((link) => !(link in images));
	const writeupFile = doocsWriteup?.path ?? null;
	const downloaded = await downloadImages({
		slug,
		links: pending,
		resolve: (link) => resolve(link, writeupFile),
	});
	await save(imagesFile, { ...images, ...downloaded });
	if (!existsSync(path.join(folder, PLAYGROUNDS))) await save(path.join(folder, PLAYGROUNDS), {});
	const question = { ...summary, statement, officialSolution: solution, communitySolutions: [] };
	await save(file, QuestionSchema.parse(question));
	console.log(`${saved === null ? "fetched" : "solved"} ${slug}`);
}

/** Saves the question's templates; none, with a warning, when doocs does not have it. */
async function saveTemplates(slug: string, templates: leetcode.Template[] | undefined) {
	const file = path.join(FETCHED, slug, TEMPLATES);
	if (templates !== undefined) return save(file, templates);
	console.warn(`${slug}: no templates in doocs`);
	await save(file, []);
}

/**
 * Saves the templates of the saved questions without them, from doocs' scrape, downloaded only
 * when one lacks them.
 */
async function fetchTemplates(slugs: string[]) {
	const missing = slugs.filter(
		(slug) =>
			existsSync(path.join(FETCHED, slug, QUESTION)) &&
			!existsSync(path.join(FETCHED, slug, TEMPLATES)),
	);
	if (missing.length === 0) return;
	const templates = await doocsTemplates();
	await Promise.all(missing.map((slug) => saveTemplates(slug, templates.get(slug))));
}

const [repositories, premium] = await Promise.all([sources(), premiumQuestions()]);
for (const group of batch(premium, PARALLEL_QUESTIONS)) {
	await Promise.all(group.map((summary) => fetchPremium(summary, repositories)));
}
await fetchTemplates(premium.map(({ slug }) => slug));
console.log(`checked ${premium.length} premium questions`);

/**
 * Packages the questions in tmp/leetcode/raw for indexing, into tmp/leetcode/packaged/<slug>/:
 * question.json, each text with its Markdown (leetcode/markdown.ts), each playground replaced by
 * its code and each image link pointing at the image copied beside it, and its templates in the
 * languages we offer. A playground or image that was never downloaded keeps its link.
 *
 * - Reads tmp/leetcode/raw and leaves it untouched; needs no network.
 * - Packages a question again only when its files in tmp/leetcode/raw changed since, e.g. once
 *   premium finds its solution.
 * - Writes nothing if any question in tmp/leetcode/raw is missing a file; run scrape or premium
 *   first.
 *
 * Usage: pnpm scripts leetcode:package
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { leetcode } from "@xhire/api";
import { CODE_LANGUAGES, type CodeLanguage } from "@xhire/common";
import type { QuestionTemplates } from "@xhire/db/schemas";

import {
	type Converted,
	FETCHED,
	IMAGE,
	IMAGES,
	ImagesSchema,
	original,
	PACKAGED,
	PLAYGROUND,
	PLAYGROUNDS,
	PlaygroundsSchema,
	QUESTION,
	type Question,
	QuestionSchema,
	TEMPLATES,
	TemplatesSchema,
} from "@/leetcode/copy";
import { fenceOf, solutionOf, statementOf } from "@/leetcode/markdown";
import { PART, read, save, slugs } from "@/lib/files";

/** The files a question needs from fetch before it can be packaged. */
const FETCHED_FILES = [QUESTION, PLAYGROUNDS, TEMPLATES, IMAGES];

/**
 * LeetCode's languages whose templates we skip: Python 2, as its `python3` is our `python`, and
 * the SQL dialects but MySQL, whose is our `sql`.
 */
const SKIPPED = new Set(["python", "mssql", "postgresql", "oraclesql"]);

/**
 * The templates in the languages we offer, by our id:
 *   [python3: a, python: b, golang: c, mysql: d, mssql: e, dart: f] → { python: a, go: c, sql: d }
 */
function templatesOf(templates: leetcode.Template[]): QuestionTemplates {
	return Object.fromEntries(
		templates
			.filter(({ language }) => !SKIPPED.has(language))
			.flatMap(({ language, code }): [CodeLanguage, string][] => {
				const id = CODE_LANGUAGES.find((each) => each === fenceOf(language));
				return id === undefined ? [] : [[id, code]];
			}),
	);
}

/** The text with each image link pointing at its downloaded file. */
function withImages(text: string, images: Record<string, string | null>) {
	return text.replace(IMAGE, (match, before: string, link: string) => {
		const file = images[link];
		return file ? `${before}${file}` : match;
	});
}

/** The playground's code as Markdown code blocks, one per language. */
function codeBlocks(codes: leetcode.PlaygroundCode[]) {
	return codes
		.map(({ language, code }) => `\`\`\`${fenceOf(language)}\n${code}\n\`\`\``)
		.join("\n\n");
}

/** The text with each playground replaced by its code. */
function withCode(text: string, codes: Record<string, leetcode.PlaygroundCode[] | null>) {
	return text.replace(PLAYGROUND, (iframe, id: string) => {
		const code = codes[id];
		return code?.length ? codeBlocks(code) : iframe;
	});
}

/**
 * Packages the fetched question into its folder, through a temporary one so an interrupted run
 * never leaves half a question behind. Each text is converted from its source, then images are
 * rewritten before playgrounds, so code is never scanned.
 */
async function packageQuestion(slug: string) {
	const from = path.join(FETCHED, slug);
	const [question, codes, templates, images] = await Promise.all([
		read(path.join(from, QUESTION), QuestionSchema),
		read(path.join(from, PLAYGROUNDS), PlaygroundsSchema),
		read(path.join(from, TEMPLATES), TemplatesSchema),
		read(path.join(from, IMAGES), ImagesSchema),
	]);
	const rewrite = (text: string) => withCode(withImages(text, images), codes);
	const solution = (text: NonNullable<Question["officialSolution"]>) => {
		const markdown = original(text);
		return { original: rewrite(markdown), md: rewrite(solutionOf(markdown)) };
	};
	const html = original(question.statement);
	const packaged: Converted = {
		...question,
		statement: { html: withImages(html, images), md: withImages(statementOf(html), images) },
		officialSolution:
			question.officialSolution === null ? null : solution(question.officialSolution),
		communitySolutions: question.communitySolutions.map((each) => ({
			...each,
			content: solution(each.content),
		})),
		templates: templatesOf(templates),
	};

	const folder = path.join(PACKAGED, slug);
	const part = `${folder}${PART}`;
	await rm(part, { recursive: true, force: true });
	await mkdir(part, { recursive: true });
	const files = new Set(Object.values(images).filter((file) => file !== null));
	await Promise.all([
		save(path.join(part, QUESTION), packaged),
		...[...files].map((file) => copyFile(path.join(from, file), path.join(part, file))),
	]);
	await rm(folder, { recursive: true, force: true });
	await rename(part, folder);
}

/** Whether the question is unpackaged, or fetched again since it was packaged. */
async function outdated(slug: string): Promise<boolean> {
	const packaged = path.join(PACKAGED, slug, QUESTION);
	if (!existsSync(packaged)) return true;
	const [{ mtimeMs: packagedAt }, ...fetched] = await Promise.all(
		[packaged, ...FETCHED_FILES.map((file) => path.join(FETCHED, slug, file))].map((file) =>
			stat(file),
		),
	);
	return fetched.some(({ mtimeMs }) => mtimeMs > packagedAt);
}

const fetched = await slugs(FETCHED);
const unfinished = fetched.filter((slug) =>
	FETCHED_FILES.some((file) => !existsSync(path.join(FETCHED, slug, file))),
);
if (unfinished.length > 0) {
	console.error(
		`${unfinished.length} questions are not fully scraped: pnpm scripts leetcode:scrape`,
	);
	process.exit(1);
}

const stale = await Promise.all(fetched.map(outdated));
const pending = fetched.filter((_, index) => stale.at(index));
for (const slug of pending) await packageQuestion(slug);
console.log(`packaged ${pending.length} questions, ${fetched.length} in all`);

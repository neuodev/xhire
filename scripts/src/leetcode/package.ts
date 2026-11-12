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
	filter,
	find,
	flatMap,
	fromEntries,
	isNonNull,
	map,
	pipe,
	unique,
	values,
	zip,
} from "remeda";

import {
	FETCHED,
	IMAGE,
	IMAGES,
	ImagesSchema,
	PACKAGED,
	type Packaged,
	PLAYGROUND,
	PLAYGROUNDS,
	PlaygroundsSchema,
	QUESTION,
	type Question,
	QuestionSchema,
	readOriginal,
	TEMPLATES,
	TemplatesSchema,
} from "@/leetcode/copy";
import { convertSolution, convertStatement, nameFence } from "@/leetcode/markdown";
import { PART, read, save, slugs } from "@/lib/files";
import { mapInSequence } from "@/lib/sequence";

/** The files a question needs from fetch before it can be packaged. */
const FETCHED_FILES = [QUESTION, PLAYGROUNDS, TEMPLATES, IMAGES];

/**
 * LeetCode's languages whose templates we skip: Python 2, as its `python3` is our `python`, and
 * the SQL dialects but MySQL, whose is our `sql`.
 */
const SKIPPED_LANGUAGES = new Set(["python", "mssql", "postgresql", "oraclesql"]);

/** What a fetched question's files hold, read. */
type Fetched = {
	/** question.json. */
	question: Question;
	/** playgrounds.json: each playground's code per language, by its id; null for one deleted. */
	codesById: Record<string, leetcode.PlaygroundCode[] | null>;
	/** templates.json. */
	templates: leetcode.Template[];
	/** images.json: each image link's file, by the link; null for one not downloaded. */
	fileByLink: Record<string, string | null>;
};

/**
 * The templates in the languages we offer, by our id:
 *   [python3: a, python: b, golang: c, mysql: d, mssql: e, dart: f] → { python: a, go: c, sql: d }
 */
function pickTemplates(templates: leetcode.Template[]): QuestionTemplates {
	return pipe(
		templates,
		filter((template) => !SKIPPED_LANGUAGES.has(template.language)),
		flatMap((template): [CodeLanguage, string][] => {
			const id = find(CODE_LANGUAGES, (language) => language === nameFence(template.language));
			if (id === undefined) return [];
			return [[id, template.code]];
		}),
		fromEntries(),
	);
}

/**
 * The text with each image link pointing at its downloaded file; a link not downloaded stays:
 *   ![](../Figures/1/a.png), { "../Figures/1/a.png": "3f9a1c2e.png" } → ![](3f9a1c2e.png)
 */
function pointImages(text: string, fileByLink: Record<string, string | null>): string {
	return text.replace(IMAGE, (match, before: string, link: string) => {
		const file = fileByLink[link];
		if (file === undefined || file === null) return match;
		return `${before}${file}`;
	});
}

/**
 * The playground's code as Markdown code blocks, one per language:
 *   [{ language: "python3", code: "x = 1" }] → "```python\nx = 1\n```"
 */
function writeCodeBlocks(codes: leetcode.PlaygroundCode[]): string {
	return map(codes, (each) => `\`\`\`${nameFence(each.language)}\n${each.code}\n\`\`\``).join(
		"\n\n",
	);
}

/** The text with each playground replaced by its code; one deleted, or never fetched, stays. */
function embedCode(
	text: string,
	codesById: Record<string, leetcode.PlaygroundCode[] | null>,
): string {
	return text.replace(PLAYGROUND, (iframe, id: string) => {
		const codes = codesById[id];
		if (codes === undefined || codes === null || codes.length === 0) return iframe;
		return writeCodeBlocks(codes);
	});
}

/**
 * The fetched question as package writes it. Each text is converted from its source, then images
 * are pointed at before playgrounds are embedded, so code is never scanned for images.
 */
function convertQuestion(fetched: Fetched): Packaged {
	/** A text's links pointed at its images, then its playgrounds embedded. */
	const rewrite = (text: string) =>
		embedCode(pointImages(text, fetched.fileByLink), fetched.codesById);

	/** A solution as fetched, and as tidied Markdown, both rewritten. */
	const convert = (text: NonNullable<Question["officialSolution"]>) => {
		const markdown = readOriginal(text);
		return { original: rewrite(markdown), md: rewrite(convertSolution(markdown)) };
	};

	const question = fetched.question;
	const html = readOriginal(question.statement);
	return {
		...question,
		statement: {
			html: pointImages(html, fetched.fileByLink),
			md: pointImages(convertStatement(html), fetched.fileByLink),
		},
		officialSolution:
			question.officialSolution === null ? null : convert(question.officialSolution),
		communitySolutions: map(question.communitySolutions, (each) => ({
			...each,
			content: convert(each.content),
		})),
		templates: pickTemplates(fetched.templates),
	};
}

/** A fetched question's files, read and checked against their shapes. */
async function readFetched(slug: string): Promise<Fetched> {
	const from = path.join(FETCHED, slug);
	const [question, codesById, templates, fileByLink] = await Promise.all([
		read(path.join(from, QUESTION), QuestionSchema),
		read(path.join(from, PLAYGROUNDS), PlaygroundsSchema),
		read(path.join(from, TEMPLATES), TemplatesSchema),
		read(path.join(from, IMAGES), ImagesSchema),
	]);
	return { question, codesById, templates, fileByLink };
}

/**
 * Packages the fetched question into its folder, through a temporary one so an interrupted run
 * never leaves half a question behind: question.json, and the images it points at copied beside it.
 *   two-sum → tmp/leetcode/packaged/two-sum.part, then renamed to tmp/leetcode/packaged/two-sum
 */
async function packageQuestion(slug: string): Promise<void> {
	const fetched = await readFetched(slug);
	const packaged = convertQuestion(fetched);

	/** The folder written whole beside its place, then moved there in one step. */
	const folder = path.join(PACKAGED, slug);
	const part = `${folder}${PART}`;
	await rm(part, { recursive: true, force: true });
	await mkdir(part, { recursive: true });
	const images = pipe(values(fetched.fileByLink), filter(isNonNull), unique());
	await Promise.all([
		save(path.join(part, QUESTION), packaged),
		...map(images, (file) => copyFile(path.join(FETCHED, slug, file), path.join(part, file))),
	]);
	await rm(folder, { recursive: true, force: true });
	await rename(part, folder);
}

/**
 * Whether the question is unpackaged, or any of its files fetched again since it was packaged:
 *   packaged at 10:00, images.json written at 10:05 → true;  every file older → false
 */
async function isOutdated(slug: string): Promise<boolean> {
	const packaged = path.join(PACKAGED, slug, QUESTION);
	if (!existsSync(packaged)) return true;
	const [packagedStats, ...fetchedStats] = await Promise.all(
		map([packaged, ...map(FETCHED_FILES, (file) => path.join(FETCHED, slug, file))], (file) =>
			stat(file),
		),
	);
	return fetchedStats.some((stats) => stats.mtimeMs > packagedStats.mtimeMs);
}

/** Every fetched question, and those missing a file, which stop the run before it writes anything. */
const fetched = await slugs(FETCHED);
const unfinished = filter(fetched, (slug) =>
	FETCHED_FILES.some((file) => !existsSync(path.join(FETCHED, slug, file))),
);
if (unfinished.length > 0) {
	console.error(
		`${unfinished.length} questions are not fully scraped: pnpm scripts leetcode:scrape`,
	);
	process.exit(1);
}

/** The questions packaged anew: those outdated, one after another. */
const outdated = await Promise.all(map(fetched, isOutdated));
const pending = pipe(
	zip(fetched, outdated),
	filter(([, stale]) => stale),
	map(([slug]) => slug),
);
await mapInSequence(pending, packageQuestion);
console.log(`packaged ${pending.length} questions, ${fetched.length} in all`);

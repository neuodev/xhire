/**
 * Packages the questions in tmp/leetcode for backup and indexing, into tmp/questions/<slug>/:
 * question.json, with each playground replaced by its code and each image link pointing at the
 * image copied beside it. A playground or image that was never downloaded keeps its link.
 *
 * - Reads tmp/leetcode and leaves it untouched; needs no network.
 * - Packages a question again only when its files in tmp/leetcode changed since, e.g. once
 *   premium finds its solution.
 * - Writes nothing if any question in tmp/leetcode is missing a file; run scrape or premium first.
 * - Writes nothing if a question to package lacks its Markdown, which it names; run html to
 *   markdown (outside this repo) first.
 *
 * Usage: pnpm scripts leetcode:package
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { leetcode } from "@xhire/api";

import {
	ConvertedSchema,
	FETCHED,
	IMAGE,
	IMAGES,
	ImagesSchema,
	PACKAGED,
	PLAYGROUND,
	PLAYGROUNDS,
	PlaygroundsSchema,
	QUESTION,
	QuestionSchema,
} from "@/leetcode/copy";
import { PART, read, save, slugs } from "@/lib/files";

/** Markdown's name for a code block's language, where LeetCode's differs. */
const FENCES: Record<string, string> = {
	python3: "python",
	golang: "go",
	mysql: "sql",
	mssql: "sql",
	oraclesql: "sql",
	postgresql: "sql",
};

/** The files a question needs from fetch before it can be packaged. */
const FETCHED_FILES = [QUESTION, PLAYGROUNDS, IMAGES];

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
		.map(({ language, code }) => `\`\`\`${FENCES[language] ?? language}\n${code}\n\`\`\``)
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
 * never leaves half a question behind. Images are rewritten first, so code is never scanned.
 */
async function packageQuestion(slug: string) {
	const from = path.join(FETCHED, slug);
	const [question, codes, images] = await Promise.all([
		read(path.join(from, QUESTION), ConvertedSchema),
		read(path.join(from, PLAYGROUNDS), PlaygroundsSchema),
		read(path.join(from, IMAGES), ImagesSchema),
	]);
	const rewrite = (text: string) => withCode(withImages(text, images), codes);
	const solution = ({ original, md }: { original: string; md: string }) => ({
		original: rewrite(original),
		md: rewrite(md),
	});
	const { html, md } = question.statement;
	const packaged = {
		...question,
		statement: { html: withImages(html, images), md: withImages(md, images) },
		officialSolution: question.officialSolution && solution(question.officialSolution),
		communitySolutions: question.communitySolutions.map((each) => ({
			...each,
			content: solution(each.content),
		})),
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

/** Whether every text of the fetched question has its Markdown. */
async function converted(slug: string): Promise<boolean> {
	const question = await read(path.join(FETCHED, slug, QUESTION), QuestionSchema);
	return ConvertedSchema.safeParse(question).success;
}

const stale = await Promise.all(fetched.map(outdated));
const pending = fetched.filter((_, index) => stale.at(index));
const ready = await Promise.all(pending.map(converted));
const unconverted = pending.filter((_, index) => !ready.at(index));
if (unconverted.length > 0) {
	console.error(
		`${unconverted.length} questions lack their Markdown, run html to markdown: ${unconverted.join(", ")}`,
	);
	process.exit(1);
}
for (const slug of pending) await packageQuestion(slug);
console.log(`packaged ${pending.length} questions, ${fetched.length} in all`);

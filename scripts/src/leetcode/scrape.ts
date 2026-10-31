/**
 * Scrapes LeetCode's free questions into tmp/leetcode/raw/<slug>/: question.json (the statement,
 * the official solution and the 3 most upvoted community ones), playgrounds.json (the code of
 * the editors those solutions embed), templates.json (the code each language's editor starts
 * with), images.json and the images they show.
 *
 * - Calls LeetCode's API and downloads images; writes only to tmp/leetcode/raw.
 * - Saves each file once: a rerun fills in what is missing and never refreshes what is saved.
 * - Leaves premium questions to leetcode:premium.
 *
 * Usage: pnpm scripts leetcode:scrape
 */

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { leetcode } from "@xhire/api";

import {
	FETCHED,
	IMAGES,
	imageLinks,
	PLAYGROUNDS,
	playgroundIds,
	QUESTION,
	type Question,
	QuestionSchema,
	TEMPLATES,
} from "@/leetcode/copy";
import { downloadImages } from "@/leetcode/images";
import { read, save } from "@/lib/files";
import { retrying } from "@/lib/retry";

/** The most upvoted community solutions kept per question. */
const COMMUNITY_SOLUTIONS = 3;

/**
 * Questions per page: the most LeetCode answers one with, and the most whose templates are
 * asked in one query, which LeetCode answers in about 2 seconds.
 */
const PAGE_SIZE = 100;

/** Where root-relative image links point: they are old community uploads, `/uploads/…`. */
const DISCUSS = "https://discuss.leetcode.com";

/** Every free question, a page at a time, from the page at `skip` on. */
async function* freePages(skip = 0): AsyncGenerator<leetcode.QuestionSummary[]> {
	const { questions, next } = await retrying(() =>
		leetcode.list({ skip, pageSize: PAGE_SIZE, access: "free" }),
	);
	yield questions;
	if (next !== null) yield* freePages(next);
}

/** The question as saved before, or fetched and saved now; null when it went premium since. */
async function fetchQuestion(slug: string): Promise<Question | null> {
	const file = path.join(FETCHED, slug, QUESTION);
	if (existsSync(file)) return read(file, QuestionSchema);
	const [found, communitySolutions] = await retrying(() =>
		Promise.all([
			leetcode.question(slug),
			leetcode.communitySolutions({ slug, limit: COMMUNITY_SOLUTIONS }),
		]),
	);
	if (found === null) return null;
	const question = { ...found, communitySolutions };
	await mkdir(path.dirname(file), { recursive: true });
	await save(file, question);
	console.log(`fetched ${slug}`);
	return question;
}

/** Saves the code of the playgrounds the question's solutions embed, unless saved before. */
async function fetchPlaygrounds(slug: string, question: Question) {
	const file = path.join(FETCHED, slug, PLAYGROUNDS);
	if (existsSync(file)) return;
	const codes = await retrying(() => leetcode.playgrounds(playgroundIds(question)));
	for (const [id, code] of Object.entries(codes)) {
		if (!code?.length) console.warn(`${slug}: playground ${id} not found`);
	}
	await save(file, codes);
}

/**
 * Where a link in the question points: a root-relative one at Discuss, any other relative one
 * (`../Figures/…`) at its solution page.
 */
function resolve(slug: string, link: string): URL | null {
	const page = link.startsWith("/") ? DISCUSS : `https://leetcode.com/problems/${slug}/solution/`;
	return URL.parse(link, page);
}

/** Downloads the images the question shows and saves each link's file, unless saved before. */
async function fetchImages(slug: string, question: Question) {
	const file = path.join(FETCHED, slug, IMAGES);
	if (existsSync(file)) return;
	const links = imageLinks(question);
	await save(file, await downloadImages({ slug, links, resolve: (link) => resolve(slug, link) }));
}

/** Scrapes the question and what its solutions embed, each file unless saved before. */
async function scrapeQuestion(slug: string) {
	const question = await fetchQuestion(slug);
	if (question === null) return;
	await fetchPlaygrounds(slug, question);
	await fetchImages(slug, question);
}

/** Saves the question's templates; none when it went premium since, as LeetCode hides them. */
async function saveTemplates(slug: string, templates: leetcode.Template[] | null) {
	if (templates === null) return console.warn(`${slug}: no templates, as it is premium now`);
	await save(path.join(FETCHED, slug, TEMPLATES), templates);
}

/**
 * Saves the templates of the scraped questions among these that have none saved, in one query.
 * A question not scraped (gone premium since) is left out, so its folder is never made for them.
 */
async function fetchTemplates(slugs: string[]) {
	const missing = slugs.filter(
		(slug) =>
			existsSync(path.join(FETCHED, slug, QUESTION)) &&
			!existsSync(path.join(FETCHED, slug, TEMPLATES)),
	);
	const found = await retrying(() => leetcode.templates(missing));
	await Promise.all(Object.entries(found).map(([slug, each]) => saveTemplates(slug, each)));
}

for await (const page of freePages()) {
	for (const { slug } of page) await scrapeQuestion(slug);
	await fetchTemplates(page.map(({ slug }) => slug));
}

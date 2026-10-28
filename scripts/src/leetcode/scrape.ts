/**
 * Scrapes LeetCode's free questions into tmp/leetcode/raw/<slug>/: question.json (the statement,
 * the official solution and the 3 most upvoted community ones), playgrounds.json (the code of
 * the editors those solutions embed), images.json and the images they show.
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
} from "@/leetcode/copy";
import { downloadImages } from "@/leetcode/images";
import { read, save } from "@/lib/files";
import { retrying } from "@/lib/retry";

/** The most upvoted community solutions kept per question. */
const COMMUNITY_SOLUTIONS = 3;

/** Questions per page: the most LeetCode answers one with. */
const PAGE_SIZE = 100;

/** Where root-relative image links point: they are old community uploads, `/uploads/…`. */
const DISCUSS = "https://discuss.leetcode.com";

/** Every free question, from the page at `skip` on. */
async function* freeQuestions(skip = 0): AsyncGenerator<leetcode.QuestionSummary> {
	const { questions, next } = await retrying(() =>
		leetcode.list({ skip, pageSize: PAGE_SIZE, access: "free" }),
	);
	yield* questions;
	if (next !== null) yield* freeQuestions(next);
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

for await (const { slug } of freeQuestions()) {
	const question = await fetchQuestion(slug);
	if (question === null) continue;
	await fetchPlaygrounds(slug, question);
	await fetchImages(slug, question);
}

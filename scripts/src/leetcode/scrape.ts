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
import { entries, filter, forEach, map } from "remeda";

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
	withoutTemplates,
} from "@/leetcode/copy";
import { downloadImages } from "@/leetcode/images";
import { read, save } from "@/lib/files";
import { retry } from "@/lib/retry";
import { mapInSequence } from "@/lib/sequence";

/** The most upvoted community solutions kept per question. */
const COMMUNITY_SOLUTIONS = 3;

/**
 * Questions per page: the most LeetCode answers one with, and the most whose templates are
 * asked in one query, which LeetCode answers in about 2 seconds.
 */
const PAGE_SIZE = 100;

/** Where root-relative image links point: they are old community uploads, `/uploads/…`. */
const DISCUSS = "https://discuss.leetcode.com";

/** The question as saved before, or fetched and saved now; null when it went premium since. */
async function fetchQuestion(slug: string): Promise<Question | null> {
	const file = path.join(FETCHED, slug, QUESTION);
	if (existsSync(file)) return read(file, QuestionSchema);
	const [found, communitySolutions] = await retry(() =>
		Promise.all([
			leetcode.readQuestion(slug),
			leetcode.listCommunitySolutions({ slug, limit: COMMUNITY_SOLUTIONS }),
		]),
	);
	if (found === null) return null;
	const question = { ...found, communitySolutions };
	await mkdir(path.dirname(file), { recursive: true });
	await save(file, question);
	console.log(`fetched ${slug}`);
	return question;
}

/**
 * Saves the code of the playgrounds the question's solutions embed, unless saved before; a
 * warning for each LeetCode no longer has.
 */
async function fetchPlaygrounds(slug: string, question: Question): Promise<void> {
	const file = path.join(FETCHED, slug, PLAYGROUNDS);
	if (existsSync(file)) return;
	const codesById = await retry(() => leetcode.readPlaygrounds(playgroundIds(question)));
	const missing = filter(entries(codesById), ([, codes]) => codes === null || codes.length === 0);
	forEach(missing, ([id]) => console.warn(`${slug}: playground ${id} not found`));
	await save(file, codesById);
}

/**
 * Where a link in the question points: a root-relative one at Discuss, any other relative one at
 * its solution page:
 *   /uploads/a.png   → https://discuss.leetcode.com/uploads/a.png
 *   ../Figures/a.png → https://leetcode.com/problems/two-sum/Figures/a.png, from two-sum's
 */
function resolveLink(slug: string, link: string): URL | null {
	const page = link.startsWith("/") ? DISCUSS : `https://leetcode.com/problems/${slug}/solution/`;
	return URL.parse(link, page);
}

/** Downloads the images the question shows and saves each link's file, unless saved before. */
async function fetchImages(slug: string, question: Question): Promise<void> {
	const file = path.join(FETCHED, slug, IMAGES);
	if (existsSync(file)) return;
	const links = imageLinks(question);
	await save(
		file,
		await downloadImages({ slug, links, resolve: (link) => resolveLink(slug, link) }),
	);
}

/** Scrapes the question and what its solutions embed, each file unless saved before. */
async function scrapeQuestion(slug: string): Promise<void> {
	const question = await fetchQuestion(slug);
	if (question === null) return;
	await fetchPlaygrounds(slug, question);
	await fetchImages(slug, question);
}

/** Saves the question's templates; none when it went premium since, as LeetCode hides them. */
async function saveTemplates(slug: string, templates: leetcode.Template[] | null): Promise<void> {
	if (templates === null) {
		console.warn(`${slug}: no templates, as it is premium now`);
		return;
	}
	await save(path.join(FETCHED, slug, TEMPLATES), templates);
}

/**
 * Saves the templates of the scraped questions among these that have none saved, in one query.
 * A question not scraped (gone premium since) is left out, so its folder is never made for them.
 */
async function fetchTemplates(slugs: string[]): Promise<void> {
	const missing = withoutTemplates(slugs);
	const templatesBySlug = await retry(() => leetcode.readTemplates(missing));
	await Promise.all(
		map(entries(templatesBySlug), ([slug, templates]) => saveTemplates(slug, templates)),
	);
}

/**
 * Scrapes every free question from the page at `skip` on: each question on a page one after
 * another, then their templates, then the next page.
 */
async function scrapePages(skip: number): Promise<void> {
	const page = await retry(() =>
		leetcode.listQuestions({ skip, pageSize: PAGE_SIZE, access: "free" }),
	);
	await mapInSequence(page.questions, (summary) => scrapeQuestion(summary.slug));
	await fetchTemplates(map(page.questions, (summary) => summary.slug));
	if (page.next !== null) await scrapePages(page.next);
}

await scrapePages(0);

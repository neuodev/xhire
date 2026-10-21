/**
 * Indexes the packaged questions in D1's questions table, for indexing and sync: the local
 * database `pnpm web dev` uses, or production's over D1's REST API.
 */

import path from "node:path";
import { type Database, models, type NewQuestion, remote, setDb } from "@xhire/db/node";
import { getPlatformProxy } from "wrangler";
import { z } from "zod";

import { PACKAGED, QUESTION, QuestionSchema, ROOT, read, slugs } from "@/leetcode/copy";
import { settings } from "@/lib/env";

/** The most text, in bytes, one batch sends to D1: 5 MB. */
const MAX_BATCH_BYTES = 5 * 1024 * 1024;

/** Production's credentials, from scripts/.env. */
const CredentialsSchema = z.strictObject({
	accountId: z.string().min(1),
	token: z.string().min(1),
	databaseId: z.string().min(1),
});

/** Plugs in production's database, or the local one; returns what closes it. */
async function connect(production: boolean): Promise<() => Promise<void>> {
	if (production) {
		const credentials = settings(CredentialsSchema, () => ({
			accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
			token: process.env.CLOUDFLARE_API_TOKEN,
			databaseId: process.env.D1_DATABASE_ID,
		}));
		const database = remote(credentials);
		setDb(() => database);
		return async () => {};
	}
	const { env, dispose } = await getPlatformProxy<{ DB: Database }>({
		configPath: path.join(ROOT, "web/wrangler.jsonc"),
		persist: { path: path.join(ROOT, "web/.wrangler/state/v3") },
		envFiles: [],
	});
	setDb(() => env.DB);
	return dispose;
}

/** The packaged question as the database holds it, its solutions included. */
async function row(slug: string): Promise<NewQuestion> {
	const question = await read(path.join(PACKAGED, slug, QUESTION), QuestionSchema);
	return {
		source: "leetcode",
		sourceId: question.slug,
		number: question.id,
		title: question.title,
		difficulty: question.difficulty,
		tags: question.tags.map(({ name }) => name),
		statement: question.statement,
		officialSolution: question.officialSolution,
		solutions: question.communitySolutions.map(({ id, ...solution }) => ({
			...solution,
			sourceId: String(id),
		})),
	};
}

/**
 * The questions in batches of about MAX_BATCH_BYTES each, in order, so no request to D1 carries
 * every question's text at once. A question larger than the limit is a batch of its own: with a
 * 5 MB limit, questions of 3, 3 and 1 MB are batched as [3], [3, 1].
 */
function batches(rows: readonly NewQuestion[]): NewQuestion[][] {
	return rows.reduce<{ batches: NewQuestion[][]; bytes: number }>(
		({ batches, bytes }, question) => {
			const size = Buffer.byteLength(JSON.stringify(question));
			const last = batches.at(-1);
			if (last === undefined || bytes + size > MAX_BATCH_BYTES)
				return { batches: [...batches, [question]], bytes: size };
			last.push(question);
			return { batches, bytes: bytes + size };
		},
		{ batches: [], bytes: 0 },
	).batches;
}

/**
 * Adds every packaged question to the database with its solutions, or updates it, keeping its
 * id. Each batch is all or nothing; a run that fails partway leaves the batches before it
 * written, and running it again finishes the rest. Returns how many it indexed.
 */
export async function indexQuestions({ production }: { production: boolean }): Promise<number> {
	const rows: NewQuestion[] = [];
	for (const slug of await slugs(PACKAGED)) rows.push(await row(slug));
	const close = await connect(production);
	for (const questions of batches(rows)) await models.questions.upsert(questions);
	await close();
	return rows.length;
}

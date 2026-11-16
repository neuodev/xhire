/** Indexes the packaged questions in D1's questions and question_templates, for indexing and sync. */
import path from "node:path";
import { type Deployment, route } from "@xhire/common";
import { models, type NewQuestion } from "@xhire/db/node";
import { firstBy, map } from "remeda";

import { IMAGE, PACKAGED, type Packaged, PackagedSchema, QUESTION } from "@/leetcode/copy";
import { writeInBatches } from "@/lib/database";
import { read, slugs } from "@/lib/files";
import { mapInSequence } from "@/lib/sequence";

/** An image packaging copied beside question.json, by its file name: e16f2192.png. */
const PACKAGED_IMAGE = /^[0-9a-f]+\.[a-z]+$/;

/**
 * The question's write-up (for a premium one, doocs's or kamyu's), else its most upvoted
 * community solution, as Markdown; null when it has neither. With no write-up and community
 * solutions upvoted 12 and 40, it is the one upvoted 40; on a tie, the first listed.
 */
function pickSolution(question: Packaged): string | null {
	if (question.officialSolution !== null) return question.officialSolution.md;
	const top = firstBy(question.communitySolutions, [(each) => each.upvotes, "desc"]);
	if (top === undefined) return null;
	return top.content.md;
}

/**
 * The text with each image beside the question linked through the app, which reads it from R2;
 * any other link stays as it is:
 *   ![](e16f2192.png)               → ![](/r/questions/leetcode/two-sum/e16f2192.png)
 *   ![](https://x.net/a.png)        → as it is
 */
function linkImages(text: string, slug: string): string {
	return text.replace(IMAGE, (match, before: string, file: string) => {
		if (!PACKAGED_IMAGE.test(file)) return match;
		return `${before}${route("rQuestionImage", { source: "leetcode", slug, file })}`;
	});
}

/** The packaged question as the database holds it, in Markdown, its solution included. */
async function buildRow(slug: string): Promise<NewQuestion> {
	const question = await read(path.join(PACKAGED, slug, QUESTION), PackagedSchema);
	const solution = pickSolution(question);
	return {
		source: "leetcode",
		sourceId: question.slug,
		number: question.id,
		title: question.title,
		difficulty: question.difficulty,
		tags: map(question.tags, (tag) => tag.name),
		statement: linkImages(question.statement.md, slug),
		solution: solution === null ? null : linkImages(solution, slug),
		templates: question.templates,
	};
}

/**
 * Adds every packaged question to a deployment's database with its solution, or updates it,
 * keeping its id. Each batch is all or nothing; a run that fails partway leaves the batches before
 * it written, and running it again finishes the rest. Returns how many it indexed.
 */
export async function indexQuestions({
	production,
	deployment,
}: {
	production: boolean;
	deployment: Deployment;
}): Promise<number> {
	/** Every packaged question's row, read one at a time, as there are thousands. */
	const rows = await mapInSequence(await slugs(PACKAGED), buildRow);
	await writeInBatches({
		rows,
		write: (batch) => models.questions.upsert(batch),
		production,
		deployment,
	});
	return rows.length;
}

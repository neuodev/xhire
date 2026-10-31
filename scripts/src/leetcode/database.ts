/** Indexes the packaged questions in D1's questions and question_templates, for indexing and sync. */

import path from "node:path";
import { route } from "@xhire/common";
import { models, type NewQuestion } from "@xhire/db/node";

import { type Converted, ConvertedSchema, IMAGE, PACKAGED, QUESTION } from "@/leetcode/copy";
import { writeInBatches } from "@/lib/database";
import { read, slugs } from "@/lib/files";

/**
 * The question's write-up (for a premium one, doocs's or kamyu's), else its most upvoted
 * community solution, as Markdown; null when it has neither. With no write-up and community
 * solutions upvoted 12 and 40, it is the one upvoted 40; on a tie, the first listed.
 */
function solution({ officialSolution, communitySolutions }: Converted): string | null {
	if (officialSolution !== null) return officialSolution.md;
	const [top] = communitySolutions.toSorted((a, b) => b.upvotes - a.upvotes);
	return top?.content.md ?? null;
}

/** An image packaging copied beside question.json, by its file name: e16f2192.png. */
const PACKAGED_IMAGE = /^[0-9a-f]+\.[a-z]+$/;

/**
 * The text with each image beside the question linked through the app, which reads it from R2:
 *   ![](e16f2192.png) → ![](/r/questions/leetcode/two-sum/e16f2192.png)
 */
function linked(text: string, slug: string): string {
	return text.replace(IMAGE, (match, before: string, file: string) => {
		if (!PACKAGED_IMAGE.test(file)) return match;
		return `${before}${route("rQuestionImage", { source: "leetcode", slug, file })}`;
	});
}

/** The packaged question as the database holds it, in Markdown, its solution included. */
async function row(slug: string): Promise<NewQuestion> {
	const question = await read(path.join(PACKAGED, slug, QUESTION), ConvertedSchema);
	const written = solution(question);
	return {
		source: "leetcode",
		sourceId: question.slug,
		number: question.id,
		title: question.title,
		difficulty: question.difficulty,
		tags: question.tags.map(({ name }) => name),
		statement: linked(question.statement.md, slug),
		solution: written === null ? null : linked(written, slug),
		templates: question.templates,
	};
}

/**
 * Adds every packaged question to the database with its solution, or updates it, keeping its
 * id. Each batch is all or nothing; a run that fails partway leaves the batches before it
 * written, and running it again finishes the rest. Returns how many it indexed.
 */
export async function indexQuestions({ production }: { production: boolean }): Promise<number> {
	const rows: NewQuestion[] = [];
	for (const slug of await slugs(PACKAGED)) rows.push(await row(slug));
	await writeInBatches({ rows, write: (batch) => models.questions.upsert(batch), production });
	return rows.length;
}

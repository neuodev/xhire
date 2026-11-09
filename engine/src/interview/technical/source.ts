import { numberLines } from "@xhire/common";

import { FILE_OVERHEAD_CHARACTERS } from "@/assessment/criteria";
import { keepWhatFits, orderForReading, readable } from "@/assessment/pack";
import type { CloneReader } from "@/assessment/repository";
import type { FileText } from "@/github/repository";

/**
 * What Sonnet reads of a repository to plan the assessment review: its HEAD, filtered, each file
 * whole and each line numbered, so the plan can point at lines our code can then check.
 */

/**
 * The most of a repository Sonnet reads, in characters, line numbers counted: 2,000,000 / 2.3 =
 * 869,565 tokens at the fewest characters a token we count (github/criteria.ts), leaving some
 * 130,000 of its 1M-token window for the prompt, the job, the instructions and the answer.
 */
export const SOURCE_CHARACTERS = 2_000_000;

/**
 * The files that fit in SOURCE_CHARACTERS, each costing its path, its numbered text and what its
 * section adds around them: src/a.ts of two 10-character lines costs 8 + (17 + 1 + 17) + 15 = 58.
 */
function keepFilesThatFit(files: readonly FileText[]): FileText[] {
	return keepWhatFits({
		items: files,
		cost: ({ path, text }) => path.length + numberLines(text).length + FILE_OVERHEAD_CHARACTERS,
		limit: SOURCE_CHARACTERS,
	});
}

/**
 * The repository's files Sonnet reads: the readable ones, in reading order, tests and the rest
 * going first when they do not all fit. Sizes are read from the tree, so a repository far over the
 * limit is not read whole only to be cut; the numbered text is then measured exactly.
 */
export async function readPlanFiles(repository: CloneReader): Promise<FileText[]> {
	const entries = await repository.tree();
	const chosen = keepWhatFits({
		items: orderForReading(readable(entries)),
		cost: ({ bytes }) => bytes,
		limit: SOURCE_CHARACTERS,
	});
	return keepFilesThatFit(await repository.texts(chosen));
}

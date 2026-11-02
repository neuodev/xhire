import { keepWhatFits } from "@/assessment/pack";
import type { TreeFile } from "@/github/tree";

/**
 * How much of a submission's HEAD goes in its archive (@xhire/common, storage.assessment.head), which the
 * candidate's call downloads once in the lobby. Pure.
 */

/**
 * The most of a repository the archive holds, in bytes before compression, so the lobby's one
 * download stays short on a repository with large binaries or committed dependencies.
 */
export const HEAD_BYTES = 50_000_000;

/**
 * The files the archive leaves out: the largest, until the rest fits in HEAD_BYTES. Keeping from the
 * smallest up leaves out exactly those, as once one no longer fits, no larger one does.
 *   10 MB, 30 MB and an 80 MB model → the model: 10 + 30 = 40 MB fits, and 40 + 80 = 120 MB does not
 *   10 MB and 30 MB                 → none
 */
export function chooseFilesToLeaveOut(files: readonly TreeFile[]): string[] {
	/** The files that fit, the smallest first. */
	const kept = new Set(
		keepWhatFits({
			items: files.toSorted((a, b) => a.bytes - b.bytes),
			cost: ({ bytes }) => bytes,
			limit: HEAD_BYTES,
		}),
	);
	return files.filter((file) => !kept.has(file)).map(({ path }) => path);
}

/**
 * The steps a playground test call goes through, from its row (schemas/playground.ts), each as the
 * page lists it: done, the one under way, the ones still to come, or the step that failed. Pure, so
 * the page and its tests read the same answer.
 *
 *   container woken → assistant joined → call ended → recording saved → video rendered
 */
import type { PlaygroundCall } from "@xhire/db/schemas";

/** The steps, in the order the call reaches them. */
export const STEP_NAMES = ["container", "joined", "ended", "recorded", "rendered"] as const;

/** One step, by name. */
export type StepName = (typeof STEP_NAMES)[number];

/** Where a step stands: reached, the one under way, still to come, or the one that failed. */
export type StepStatus = "done" | "in-progress" | "todo" | "failed";

/** A step as the page lists it: its name, where it stands, and how long it took, in seconds. */
export type Step = { name: StepName; status: StepStatus; seconds: number | null };

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/**
 * When the call reached each step, in ms since the epoch, or null while it has not; the rendered
 * step has no time of its own, so it counts as reached once its video is there, at the
 * recording's time.
 */
function readReachedAt(call: PlaygroundCall): Record<StepName, number | null> {
	return {
		container: call.createdAt,
		joined: call.joinedAt,
		ended: call.endedAt,
		recorded: call.recordedAt,
		rendered: call.video === null ? null : call.recordedAt,
	};
}

/**
 * Whole seconds from the step before to this one, or null for the first, or a step not reached:
 *   created 1,000, joined 13,400 → joined took 12 s (12.4 rounded)
 */
function readSeconds(at: number | null, before: number | null): number | null {
	if (at === null || before === null) return null;
	return Math.round((at - before) / MS_PER_SECOND);
}

/**
 * Where each step stands. Every step reached is done; the first one not reached is under way, or
 * failed once the render failed (a failure ends the call's steps); the rest are still to come.
 *   joined, nothing more          → container done, joined done, ended in-progress, recorded todo…
 *   recorded, the render failed   → … recorded done, rendered failed
 *   rendered                      → every step done
 */
export function buildSteps(call: PlaygroundCall): Step[] {
	const reachedAt = readReachedAt(call);
	const firstMissing = STEP_NAMES.findIndex((name) => reachedAt[name] === null);
	return STEP_NAMES.map((name, index) => ({
		name,
		status: readStatus({ index, firstMissing, failed: call.failure !== null }),
		seconds: readTook(name, reachedAt, index),
	}));
}

/**
 * What the step at `index` took, in whole seconds after the one before: none for the container (the
 * first, made with the call) or the rendered video, which keeps no time of its own (it counts as
 * reached at the recording's), so would always read 0.
 */
function readTook(
	name: StepName,
	reachedAt: Record<StepName, number | null>,
	index: number,
): number | null {
	if (name === "rendered") return null;
	return readSeconds(reachedAt[name], readBefore(reachedAt, index));
}

/** When the step before the one at `index` was reached; null for the first. */
function readBefore(reachedAt: Record<StepName, number | null>, index: number): number | null {
	const before = STEP_NAMES.at(index - 1);
	if (index === 0 || before === undefined) return null;
	return reachedAt[before];
}

/**
 * Where the step at `index` stands, given the first step not reached (-1 when every one is):
 *   index 2, first missing 3              → done
 *   index 3, first missing 3, not failed  → in-progress;  failed → failed
 *   index 4, first missing 3              → todo
 */
function readStatus({
	index,
	firstMissing,
	failed,
}: {
	index: number;
	firstMissing: number;
	failed: boolean;
}): StepStatus {
	if (firstMissing === -1 || index < firstMissing) return "done";
	if (index > firstMissing) return "todo";
	if (failed) return "failed";
	return "in-progress";
}

/**
 * Where the call stands as a whole, for its row in the list: the step it is on (under way, or the
 * one that failed), or its last step once every one is done.
 *   joined, nothing more → { name: "ended", status: "in-progress" }
 *   the render failed    → { name: "recorded", status: "failed" }
 *   rendered             → { name: "rendered", status: "done" }
 */
export function readCurrentStep(call: PlaygroundCall): Step {
	const steps = buildSteps(call);
	const current = steps.find((step) => step.status === "in-progress" || step.status === "failed");
	if (current !== undefined) return current;
	return { name: "rendered", status: "done", seconds: null };
}

/**
 * Whether the call has nothing more to wait for: its video built, or its render failed. The page
 * stops reading it again then.
 */
export function isSettled(call: PlaygroundCall): boolean {
	return call.video !== null || call.failure !== null;
}

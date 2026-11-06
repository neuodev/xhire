/**
 * An interview's time, as the agent keeps it: a stopwatch that runs from the interview's first
 * question, and the clocks read off it, each of so many minutes. Nothing before the first question
 * counts (the agent's greeting, the candidate getting ready, a voice that failed to speak), as the
 * time the engine and the join guard read does not (TALKED_MS, packages/db/src/models/interviews.ts).
 */

/** A minute, in ms. */
export const MINUTE_MS = 60_000;

/**
 * The time an interview has used, still until its first question, then running: what was talked
 * before this call, and this call's time since the interview started. The technical interview's two
 * halves read one, so they start together.
 */
export type Stopwatch = {
	/** The ms used so far: talked before this call, and since it started in this one. */
	readMsUsed(): number;
	/** Whether it runs: the interview has started. */
	isRunning(): boolean;
	/** Starts it at `at`, ms since the epoch, as the first question is asked; a running one stays as it is. */
	start(at: number): void;
	/** Resolves once it runs; at once for an interview that started in an earlier call. */
	started: Promise<void>;
};

/**
 * A stopwatch with `talkedMs` used before this call, running from `startedAt`, or still until it is
 * started when null:
 *
 *   talked 5 minutes, running from 10:00, at 10:04:30 → 9.5 minutes used
 *   talked 0, not started, at any time                → 0 used, until start(at)
 *   talked 0, started at 10:03, at 10:12              → 9 minutes used
 */
export function buildStopwatch({
	talkedMs,
	startedAt,
}: {
	/** The time used in the interview's earlier calls, in ms. */
	talkedMs: number;
	/** When it runs from, in ms since the epoch; null while the interview has not started. */
	startedAt: number | null;
}): Stopwatch {
	const state: { startedAt: number | null } = { startedAt };

	/** `started`, resolved by start(), or at once for an interview that started in an earlier call. */
	const { promise: started, resolve } = Promise.withResolvers<void>();
	if (startedAt !== null) resolve();

	/** This call's time since the interview started: none while it has not. */
	const readMsRunning = () => {
		if (state.startedAt === null) return 0;
		return Date.now() - state.startedAt;
	};

	return {
		readMsUsed: () => talkedMs + readMsRunning(),
		isRunning: () => state.startedAt !== null,
		start(at) {
			if (state.startedAt !== null) return;
			state.startedAt = at;
			resolve();
		},
		started,
	};
}

/**
 * An interview's clock: the minutes used, as its stopwatch counts them, and the minutes left of
 * `minutes`. The agent reads it before every reply (`describeTime`); its tools check the model's
 * choices against it (interview/tools.ts); the candidate's call counts down from it (`readMsLeft`),
 * so the two can only differ by how the words round it.
 */
export type Clock = {
	/** The whole minutes used, rounded down: 9.5 → 9. */
	readMinutesUsed(): number;
	/** The whole minutes left, as the used ones leave them: 15 − 9 = 6. */
	readMinutesLeft(): number;
	/** The ms left, exact where the minutes are whole: 5.5 minutes → 330000 here, 6 there. */
	readMsLeft(): number;
	/** "Clock: 9 of 15 minutes used, 6 left." */
	describeTime(): string;
	/** What it reads, which starts at the first question. */
	stopwatch: Stopwatch;
};

/**
 * The clock of `minutes` read off `stopwatch`:
 *
 *   of 15, 9.5 minutes used  → used 9, left 6, 5.5 minutes in ms (330000)
 *   of 15, 10 minutes used   → used 10, left 5, 5 minutes in ms (300000)
 *   of 15, 17 minutes used   → used 17, left 0, 0 ms
 *   of 15, not started       → used 0, left 15, 15 minutes in ms
 */
export function buildClock({
	minutes,
	stopwatch,
}: {
	/** The minutes the interview, or its half, has in all. */
	minutes: number;
	/** The interview's stopwatch. */
	stopwatch: Stopwatch;
}): Clock {
	const readMinutesUsed = () => Math.floor(stopwatch.readMsUsed() / MINUTE_MS);
	const readMinutesLeft = () => Math.max(minutes - readMinutesUsed(), 0);
	return {
		readMinutesUsed,
		readMinutesLeft,
		readMsLeft: () => Math.max(minutes * MINUTE_MS - stopwatch.readMsUsed(), 0),
		describeTime: () =>
			`Clock: ${readMinutesUsed()} of ${minutes} minutes used, ${readMinutesLeft()} left.`,
		stopwatch,
	};
}

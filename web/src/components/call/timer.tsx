"use client";

/** The interview's time left in the call's controls (Timer): a ring, and its digits. */
import { useTranslations } from "next-intl";

import {
	type ClockReading,
	computeShareLeft,
	formatTimeLeft,
	readMsLeft,
} from "@/components/call/clock";
import { Tooltip } from "@/components/common/tooltip";
import { useNow } from "@/hooks/now";

/** What a timer shows: the interview's minutes, which its ring empties over, and if the time shows too. */
type TimerProps = {
	/** The interview's minutes, which the ring empties over. */
	minutes: number;
	/** Whether the time shows beside the ring, not only on hover. */
	digits: boolean;
};

/**
 * The interview's time left, once the agent has said it: a ring that empties as it runs out, and the
 * time itself beside it (`digits`, for a candidate who is working and glances at it) or on hover.
 */
export function Timer({
	clock,
	...props
}: {
	/** The agent's latest word on the time left; null until it has said it. */
	clock: ClockReading | null;
} & TimerProps) {
	if (clock === null) return null;
	return <Countdown clock={clock} {...props} />;
}

/**
 * Counts down from the agent's latest word, redrawn each second; the ring's transition (Ring) fills
 * the time between.
 */
function Countdown({
	clock,
	minutes,
	digits,
}: {
	/** The agent's latest word on the time left. */
	clock: ClockReading;
} & TimerProps) {
	const t = useTranslations("call");
	const now = useNow();
	/**
	 * The time left now, as text and as the label: 754,000 ms → "12:34" → "12:34 left", read
	 * afresh each second.
	 */
	const remaining = readMsLeft({ reading: clock, now });
	const time = formatTimeLeft(remaining);
	const left = t("timeLeft", { time });
	return (
		<Tooltip content={left}>
			<span
				role="timer"
				aria-label={left}
				className="flex h-7 min-w-7 shrink-0 items-center justify-center gap-1.5"
			>
				<Ring share={computeShareLeft({ remaining, minutes })} />
				<Digits shown={digits} time={time} />
			</span>
		</Tooltip>
	);
}

/** The time left as text, 12:34; the timer's label says it to screen readers. */
function Digits({
	shown,
	time,
}: {
	/** Whether they show; nothing when not. */
	shown: boolean;
	/** The time left: "12:34". */
	time: string;
}) {
	if (!shown) return null;
	return (
		<span aria-hidden className="text-label-sm text-body tabular-nums">
			{time}
		</span>
	);
}

/**
 * DESIGN.md §10's progress ring, 16px: radius 7, 2 wide, on a faint track, its arc the accent, from
 * the top round clockwise. `pathLength` makes the circle 1 long, so the arc is simply the share:
 *
 *   share 1    → offset 0, the whole ring
 *   share 0.25 → offset 0.75, the quarter from the top to the right
 *   share 0    → offset 1, the track alone
 *
 * Each second's step glides, linearly over that second, unless the reader asks for less motion.
 */
function Ring({
	share,
}: {
	/** The share of the interview's time left, from 1 (all of it) to 0 (none). */
	share: number;
}) {
	return (
		<svg viewBox="0 0 16 16" aria-hidden className="size-4 -rotate-90">
			<circle cx={8} cy={8} r={7} fill="none" strokeWidth={2} className="stroke-hairline" />
			<circle
				cx={8}
				cy={8}
				r={7}
				fill="none"
				strokeWidth={2}
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - share}
				className="stroke-status-done transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
			/>
		</svg>
	);
}

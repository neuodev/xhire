"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { type ClockReading, clockShare, clockText, remainingAt } from "@/components/call/clock";
import { Tooltip } from "@/components/common/tooltip";

/** How often the timer redraws, in ms; the ring's transition (Ring) fills the time between. */
const TICK_MS = 1000;

/**
 * The interview's time left, once the agent has said it: a ring that empties as it runs out, and the
 * time itself on hover. Nothing for a call with no clock (the technical call, for now).
 */
export function Timer({ clock }: { clock: ClockReading | null }) {
	if (clock === null) return null;
	return <Countdown clock={clock} />;
}

/** Counts down from the agent's latest word, redrawn each second. */
function Countdown({ clock }: { clock: ClockReading }) {
	const t = useTranslations("call");
	const now = useNow();
	const remaining = remainingAt(clock, now);
	const left = t("timeLeft", { time: clockText(remaining) });
	return (
		<Tooltip content={left}>
			<span
				role="timer"
				aria-label={left}
				className="flex size-7 shrink-0 items-center justify-center"
			>
				<Ring share={clockShare(remaining)} />
			</span>
		</Tooltip>
	);
}

/** This page's monotonic time, in ms, kept fresh each TICK_MS while the component is on screen. */
function useNow(): number {
	const [now, setNow] = useState(() => performance.now());
	useEffect(() => {
		const tick = setInterval(() => setNow(performance.now()), TICK_MS);
		return () => clearInterval(tick);
	}, []);
	return now;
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
function Ring({ share }: { share: number }) {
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

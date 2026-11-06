"use client";

import { useConnectionQualityIndicator, useLocalParticipant } from "@livekit/components-react";
import { cx } from "class-variance-authority";
import type { ConnectionQuality } from "livekit-client";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { track } from "@/analytics/client";
import {
	BAR_RADIUS,
	BAR_WIDTH,
	type Bar,
	drawBars,
	readSignal,
	readWeakQuality,
	type Tone,
} from "@/components/call/signal";
import { Tooltip } from "@/components/common/tooltip";

/**
 * Each tone's colour (signal.ts): Linear's tertiary grey while the connection holds, its "At risk"
 * amber and "Off track" red when it does not (DESIGN.md §2).
 */
const TONES: Record<Tone, string> = {
	steady: "text-tertiary",
	"at-risk": "text-at-risk",
	"off-track": "text-off-track",
};

/**
 * The user's own connection as signal bars, in the call's corner beside the recording's chip, as
 * Linear draws a priority (DESIGN.md §12): a 16px icon of three rising bars, the ones not reached
 * dimmed, and its tooltip saying it in words, which screen readers read as the icon's name. Nothing
 * until LiveKit has rated the connection, so it never flashes an empty signal as the call opens.
 *
 *   ▂▄▆  "Connection is excellent"
 *   ▂··  "Connection is weak, so your voice may cut out" (amber)
 */
export function ConnectionSignal() {
	const { localParticipant } = useLocalParticipant();
	const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
	const t = useTranslations("call.connection");
	useWeakConnectionTracking(quality);
	const signal = readSignal(quality);
	if (signal === null) return null;
	const label = t(signal.level);
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				className={cx(
					"inline-flex size-6 shrink-0 items-center justify-center",
					TONES[signal.tone],
				)}
			>
				<Bars lit={signal.lit} />
			</span>
		</Tooltip>
	);
}

/** The icon itself: Linear's priority bars, 16px, in the colour of its text. */
function Bars({ lit }: { lit: number }) {
	return (
		<svg viewBox="0 0 16 16" fill="currentColor" className="size-4" aria-hidden>
			{drawBars(lit).map((bar) => (
				<BarShape key={bar.x} bar={bar} />
			))}
		</svg>
	);
}

/** One bar, its corners rounded as Linear's are. */
function BarShape({ bar }: { bar: Bar }) {
	return (
		<rect
			x={bar.x}
			y={bar.y}
			width={BAR_WIDTH}
			height={bar.height}
			rx={BAR_RADIUS}
			fillOpacity={bar.opacity}
		/>
	);
}

/**
 * Reports each time the connection turns weak or drops (call-connection-weak), so we see how often
 * a call is held over a poor network, and how often a failed one had one.
 */
function useWeakConnectionTracking(quality: ConnectionQuality): void {
	useEffect(() => {
		const weak = readWeakQuality(quality);
		if (weak === null) return;
		track("call-connection-weak", { quality: weak });
	}, [quality]);
}

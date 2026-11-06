/**
 * How the call shows the user's own connection, from the quality LiveKit's server rates it every
 * few seconds (packet loss, jitter and round trip between their browser and LiveKit): as signal
 * bars drawn like Linear's priority icon (DESIGN.md §12), three bars rising left to right, the ones
 * not reached dimmed. The bars stay left to right in Arabic too, as a phone's do.
 *
 *   excellent → ▂▄▆  all three, grey
 *   good      → ▂▄·  two, grey
 *   poor      → ▂··  one, amber
 *   lost      → ···  none, red
 *   unknown   → nothing: LiveKit has not rated it yet, in the call's first seconds
 */
import { ConnectionQuality } from "livekit-client";

/**
 * The colour the bars take: grey while the connection holds, as Linear keeps its chrome; amber and
 * red only when it is at risk or gone, its project health's "At risk" and "Off track" (DESIGN.md §2).
 */
export type Tone = "steady" | "at-risk" | "off-track";

/** A quality LiveKit has rated, which names the signal's copy (call.connection.*). */
export type Level = "excellent" | "good" | "poor" | "lost";

/** What the bars show: how many are lit, in what colour, and which quality they say. */
export type Signal = { lit: number; tone: Tone; level: Level };

/** One bar of the icon, in its 16×16 viewBox: where it stands, how tall it is, how opaque. */
export type Bar = { x: number; y: number; height: number; opacity: number };

/**
 * The bars of Linear's priority icon (DESIGN.md §12), in its 16×16 viewBox: 3 wide, 3 apart at x
 * 1.5, 6.5 and 11.5, standing on the line y = 14, 6, 9 and 12 tall.
 *   the tallest: 12 tall, standing on 14 → y = 14 − 12 = 2
 */
const BARS = [
	{ x: 1.5, height: 6 },
	{ x: 6.5, height: 9 },
	{ x: 11.5, height: 12 },
] as const;

/** How wide each bar is, in the viewBox's units. */
export const BAR_WIDTH = 3;

/** How round each bar's corners are, in the viewBox's units, as Linear rounds its priority's. */
export const BAR_RADIUS = 1;

/** The line the bars stand on, in the viewBox's units. */
const BASELINE = 14;

/** A bar not reached, as Linear dims its priority's: at 40%. */
const DIM_OPACITY = 0.4;

/** A bar reached: drawn whole. */
const LIT_OPACITY = 1;

/** Each quality LiveKit rates as its bars; one it adds fails the typecheck until it is here. */
const SIGNALS: Record<ConnectionQuality, Signal | null> = {
	[ConnectionQuality.Excellent]: { lit: 3, tone: "steady", level: "excellent" },
	[ConnectionQuality.Good]: { lit: 2, tone: "steady", level: "good" },
	[ConnectionQuality.Poor]: { lit: 1, tone: "at-risk", level: "poor" },
	[ConnectionQuality.Lost]: { lit: 0, tone: "off-track", level: "lost" },
	[ConnectionQuality.Unknown]: null,
};

/** The signal for a quality, or null while LiveKit has not rated the connection yet. */
export function readSignal(quality: ConnectionQuality): Signal | null {
	return SIGNALS[quality];
}

/**
 * The icon's bars with `lit` of them reached, the first ones from the left:
 *
 *   lit 2 → { x 1.5, y 8, height 6, opacity 1 }, { x 6.5, y 5, height 9, opacity 1 },
 *           { x 11.5, y 2, height 12, opacity 0.4 }
 */
export function drawBars(lit: number): Bar[] {
	return BARS.map((bar, index) => ({
		x: bar.x,
		y: BASELINE - bar.height,
		height: bar.height,
		opacity: index < lit ? LIT_OPACITY : DIM_OPACITY,
	}));
}

/**
 * The quality if it is one worth knowing a call went through, for analytics: poor or lost, never
 * the ones that hold, nor one not yet rated.
 *   poor → "poor"    good → null
 */
export function readWeakQuality(quality: ConnectionQuality): "poor" | "lost" | null {
	if (quality === ConnectionQuality.Poor) return "poor";
	if (quality === ConnectionQuality.Lost) return "lost";
	return null;
}

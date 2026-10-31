import { MicOff } from "lucide-react";
import type { ReactNode } from "react";

/** Each bar's head start in its bounce, in seconds, so the three move out of step. */
const BAR_DELAYS = [-0.2, -0.6, 0];

/**
 * The user's voice on their tile: bouncing bars only while we hear them, nothing while they are
 * quiet, and a red mic once they turn the mic off in the call.
 */
export function Voice({ speaking, muted }: { speaking: boolean; muted: boolean }) {
	if (muted)
		return (
			<Badge>
				<MicOff className="size-3.5 text-error" />
			</Badge>
		);
	if (!speaking) return null;
	return (
		<Badge>
			{BAR_DELAYS.map((delay) => (
				<Bar key={delay} delay={delay} />
			))}
		</Badge>
	);
}

/** A small circle in the tile's top end corner, hidden from screen readers. */
function Badge({ children }: { children: ReactNode }) {
	return (
		<span
			aria-hidden
			className="absolute end-2 top-2 flex size-7 items-center justify-center gap-0.5 rounded-full bg-canvas/80 text-ink"
		>
			{children}
		</span>
	);
}

/** A dot that bounces into a bar, or stays a dot if the user prefers reduced motion. */
function Bar({ delay }: { delay: number }) {
	return (
		<span
			className="h-1 w-1 animate-speak rounded-full bg-current motion-reduce:animate-none"
			style={{ animationDelay: `${delay}s` }}
		/>
	);
}

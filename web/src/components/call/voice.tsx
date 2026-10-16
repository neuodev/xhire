import { cx } from "class-variance-authority";
import { MicOff } from "lucide-react";
import type { ReactNode } from "react";

/** Each bar's head start in its bounce, in seconds, so the three move out of step. */
const BAR_DELAYS = [-0.2, -0.6, 0];

/** The user's voice on their tile: dots at rest, bars while they speak, a red mic while muted. */
export function Voice({ speaking, muted }: { speaking: boolean; muted: boolean }) {
	if (muted)
		return (
			<Badge className="bg-canvas/80">
				<MicOff className="size-3.5 text-error" />
			</Badge>
		);
	return (
		<Badge className={speaking ? "bg-primary text-on-primary" : "bg-canvas/80 text-mute"}>
			{BAR_DELAYS.map((delay) => (
				<Bar key={delay} delay={delay} bouncing={speaking} />
			))}
		</Badge>
	);
}

/** A small circle in the tile's top end corner, hidden from screen readers. */
function Badge({ className, children }: { className: string; children: ReactNode }) {
	return (
		<span
			aria-hidden
			className={cx(
				"absolute end-2 top-2 flex size-7 items-center justify-center gap-0.5 rounded-full transition-colors duration-200",
				className,
			)}
		>
			{children}
		</span>
	);
}

/** A dot that bounces into a bar while `bouncing`, unless the user prefers reduced motion. */
function Bar({ delay, bouncing }: { delay: number; bouncing: boolean }) {
	return (
		<span
			className={cx(
				"h-1 w-1 rounded-full bg-current motion-reduce:animate-none",
				bouncing ? "animate-speak" : "",
			)}
			style={{ animationDelay: `${delay}s` }}
		/>
	);
}

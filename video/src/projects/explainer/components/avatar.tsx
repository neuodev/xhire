import { color } from "@/shared/theme";

/**
 * What a ring around a person means: red went wrong, amber barely okay, blue the good one, ink
 * seen with no verdict yet (the team met them).
 */
export type Ring = "error" | "warning" | "link" | "ink";

type AvatarProps = {
	size: number;
	/** Silhouette tone, so a crowd is not one flat grey: 0 lightest to 2 darkest. */
	shade?: 0 | 1 | 2;
	ring?: Ring;
	/** How much of the ring shows, 0 to 1, for drawing it in. */
	ringProgress?: number;
};

const SHADES = ["faint", "mute", "body"];

/**
 * A person as a flat head and shoulders inside a circle. The ring sits outside the circle,
 * so ringed and plain avatars keep the same size and centre.
 */
export function Avatar({ size, shade = 0, ring, ringProgress = 1 }: AvatarProps) {
	const fill = color(SHADES.at(shade) ?? "faint");

	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 48 48"
			overflow="visible"
			aria-hidden
		>
			<circle
				cx="24"
				cy="24"
				r="24"
				fill={color("hairline-soft")}
			/>
			<circle
				cx="24"
				cy="19"
				r="8"
				fill={fill}
			/>
			<path
				d="M8 42c2.5-8 9-12 16-12s13.5 4 16 12a24 24 0 0 1-32 0z"
				fill={fill}
			/>
			<RingStroke
				ring={ring}
				progress={ringProgress}
			/>
		</svg>
	);
}

function RingStroke({ ring, progress }: { ring?: Ring; progress: number }) {
	if (!ring || progress <= 0) return null;

	return (
		<circle
			cx="24"
			cy="24"
			r="27.5"
			fill="none"
			stroke={color(ring)}
			strokeWidth="3"
			pathLength={1}
			strokeDasharray={1}
			strokeDashoffset={1 - progress}
			transform="rotate(-90 24 24)"
		/>
	);
}

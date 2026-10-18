"use client";

import { Slider as Base } from "@base-ui/react/slider";
import { cx } from "class-variance-authority";

type Props = {
	label: string;
	value: number;
	min: number;
	/**
	 * Where the track ends: the whole track is always within reach. It may change as other
	 * values do (a stage holds at most the candidates of the one before it).
	 */
	max: number;
	step?: number;
	tone?: "ink" | "link";
	look?: Look;
	onChange(value: number): void;
};

/**
 * How the slider draws itself:
 *   handle: a white thumb on a 6px track, always in view, for a control dragged on purpose
 *     (the pricing calculator).
 *   scrubber: a 4px track whose fill shows progress; hovering thickens it and brings in a
 *     small ink dot at the fill's end (a video's seek bar). Without hover (phones) or under
 *     keyboard focus, the dot shows.
 */
type Look = "handle" | "scrubber";

const LOOKS: Record<Look, { track: string; thumb: string }> = {
	handle: {
		track: "h-1.5",
		thumb: "size-6 border border-hairline bg-canvas-elevated shadow-float",
	},
	scrubber: {
		track: "h-1 transition-[height] group-hover/slider:h-1.5",
		thumb:
			"size-3 bg-ink opacity-0 transition-opacity group-hover/slider:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
	},
};

/**
 * A slider in the page's style: a track filled from the start side under a white thumb, with a
 * touch area well beyond what it draws so it is easy to catch. The track runs from 0 to `max`,
 * so its fill reads as a share of what the value may reach, and the thumb stops at `min`.
 * Base UI makes it work by keyboard and screen reader, and fill the page's way.
 */
export function Slider({
	label,
	value,
	min,
	max,
	step = 1,
	tone = "ink",
	look = "handle",
	onChange,
}: Props) {
	return (
		<Base.Root
			value={value}
			min={0}
			// A track from 0 to 0 has no length to place the thumb on; give it one step.
			max={Math.max(max, step)}
			step={step}
			onValueChange={(next) => onChange(Math.min(max, Math.max(min, next)))}
			className="w-full"
		>
			<Base.Control className="group/slider flex h-8 w-full cursor-pointer touch-none items-center">
				<Base.Track className={cx("relative w-full rounded-pill bg-hairline", LOOKS[look].track)}>
					<Base.Indicator className={cx("rounded-pill", tone === "link" ? "bg-link" : "bg-ink")} />
					<Base.Thumb
						aria-label={label}
						className={cx(
							"rounded-full outline-none transition-transform before:absolute before:-inset-2.5 hover:scale-110 focus-visible:outline-2 focus-visible:outline-link active:scale-110",
							LOOKS[look].thumb,
						)}
					/>
				</Base.Track>
			</Base.Control>
		</Base.Root>
	);
}

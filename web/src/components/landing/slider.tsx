"use client";

import { Slider as Base } from "@base-ui/react/slider";
import { cx } from "class-variance-authority";

type Props = {
	label: string;
	value: number;
	min: number;
	max: number;
	// Where the track ends; past `max`, up to here, it shows as out of reach.
	scale: number;
	step?: number;
	tone?: "ink" | "link";
	onChange(value: number): void;
};

// A slider in the page's style: a track filled from the start side under a white thumb, with a
// touch area well beyond what it draws so it is easy to catch. The track keeps one scale; the
// part beyond what the value may reach is hatched, and the thumb stops at its edge. Base UI
// makes it work by keyboard and screen reader, and fill the page's way.
export function Slider({ label, value, min, max, scale, step = 1, tone = "ink", onChange }: Props) {
	const blocked = scale > 0 ? 1 - max / scale : 0;

	return (
		<Base.Root
			value={value}
			min={0}
			max={scale}
			step={step}
			onValueChange={(next) => onChange(Math.min(max, Math.max(min, next)))}
			className="w-full"
		>
			<Base.Control className="flex h-8 w-full cursor-pointer touch-none items-center">
				<Base.Track className="relative h-1.5 w-full rounded-pill bg-hairline">
					<span
						aria-hidden
						className="absolute inset-y-0 end-0 rounded-e-pill bg-canvas-elevated bg-[repeating-linear-gradient(-45deg,var(--hairline)_0_2px,transparent_2px_5px)]"
						style={{ width: `${blocked * 100}%` }}
					/>
					<Base.Indicator className={cx("rounded-pill", tone === "link" ? "bg-link" : "bg-ink")} />
					<Base.Thumb
						aria-label={label}
						className="size-6 rounded-full border border-hairline bg-canvas-elevated shadow-float outline-none transition-transform before:absolute before:-inset-2.5 hover:scale-110 focus-visible:outline-2 focus-visible:outline-link active:scale-110"
					/>
				</Base.Track>
			</Base.Control>
		</Base.Root>
	);
}

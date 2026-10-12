import { random, useCurrentFrame } from "remotion";

type WaveProps = {
	/** Keeps each wave's rhythm its own, and the same on every render. */
	seed: string;
	bars: number;
	/** One bar's width and the space between bars, in px. */
	width: number;
	gap: number;
	/** The tallest a bar gets, in px. */
	height: number;
	color: string;
	/** How loud the voice is, 0 (silent, short still bars) to 1 (speaking). */
	level: number;
};

/** A voice as a row of rounded bars, vertically centred, that move only while there is a voice. */
export function Wave({ seed, bars, width, gap, height, color, level }: WaveProps) {
	const frame = useCurrentFrame();
	const keys = Array.from({ length: bars }, (_, bar) => `${seed}-${bar}`);

	return (
		<div style={{ display: "flex", alignItems: "center", gap, height }}>
			{keys.map((key) => (
				<Bar
					key={key}
					seed={key}
					frame={frame}
					width={width}
					height={height}
					color={color}
					level={level}
				/>
			))}
		</div>
	);
}

type BarProps = Omit<WaveProps, "bars" | "gap"> & { frame: number };

/** One bar: a still stub when quiet, rising and falling at its own pace while speaking. */
function Bar({ seed, frame, width, height, color, level }: BarProps) {
	const phase = random(`${seed}-phase`) * Math.PI * 2;
	const pace = 0.28 + random(`${seed}-pace`) * 0.22;
	const swing = 0.5 + 0.5 * Math.sin(frame * pace + phase);
	const size = Math.max(width, height * (0.2 + 0.8 * level * swing));

	return (
		<div
			style={{
				width,
				height: size,
				borderRadius: width / 2,
				background: color,
			}}
		/>
	);
}

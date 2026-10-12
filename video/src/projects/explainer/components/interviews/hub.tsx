import {
	AbsoluteFill,
	interpolate,
	random,
	spring,
	useCurrentFrame,
	useVideoConfig,
} from "remotion";
import { beats } from "@/projects/explainer/components/interviews/beats";
import { handover } from "@/projects/explainer/components/interviews/call";
import {
	ALONE,
	CENTRES,
	CROWDS,
	HUBS,
	MINI,
	type Slot,
} from "@/projects/explainer/components/interviews/layout";
import { MiniCall } from "@/projects/explainer/components/interviews/mini";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { type Format, FRAMES, useFormat } from "@/projects/explainer/format";
import { localized } from "@/projects/explainer/language";
import { Mark } from "@/shared/brand";
import { color } from "@/shared/theme";

/** The small call rises from the centre to its place in the hub over these frames. */
const rise = localized(() => ({ from: beats.hub - 2, to: beats.hub + 10 }));

/**
 * Every other call pops in this soon after the one before it, from the centre outwards, so
 * the hub is whole about 16 frames after it starts, well before "كلهم".
 */
const STAGGER = 0.4;

const POP = 6;

type Pop = { slot: Slot; at: number };

/** The calls that pop in around the small one, each with the frame it starts. */
function pops(format: Format): Pop[] {
	const { slots, lead } = CROWDS[format];
	return slots
		.filter((slot) => slot.id !== lead?.id)
		.map((slot, order) => ({ slot, at: beats.hub + 2 + order * STAGGER }));
}

const POPS = localized(
	(): Record<Format, Pop[]> => ({ landscape: pops("landscape"), portrait: pops("portrait") }),
);

/** A dot of activity takes this many frames to run out along a spoke. */
const PULSE = 24;

/** The hub: the Xhire interviewer in the centre, joined by spokes to dozens of live calls. */
export function Hub() {
	return (
		<AbsoluteFill>
			<Spokes />
			<Pulses />
			<Calls />
			<Lead />
			<Centre />
		</AbsoluteFill>
	);
}

/** How far a call has popped in, 0 to 1, without overshoot. */
function usePop(at: number): number {
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	return spring({ frame: frame - at, fps, config: { damping: 200 }, durationInFrames: POP });
}

/** The centre grows in once the small call has risen clear of it. */
function centred(): number {
	return beats.hub + 5;
}

/** The Xhire interviewer at the centre, an ink circle with the white mark. */
function Centre() {
	const shown = usePop(centred());
	const format = useFormat();
	if (shown <= 0) return null;

	const centre = CENTRES[format];
	const hub = HUBS[format];

	return (
		<div
			style={{
				position: "absolute",
				left: centre.x - hub.size / 2,
				top: centre.y - hub.size / 2,
				width: hub.size,
				height: hub.size,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				borderRadius: "50%",
				background: color("ink"),
				scale: String(shown),
			}}
		>
			<Mark
				height={hub.mark}
				inverted
			/>
		</div>
	);
}

/** The calls around the centre, popping in as a wave. */
function Calls() {
	return POPS[useFormat()].map((pop) => (
		<Call
			key={pop.slot.id}
			pop={pop}
		/>
	));
}

/** One call in its place on a ring. */
function Call({ pop }: { pop: Pop }) {
	const shown = usePop(pop.at);
	const centre = CENTRES[useFormat()];
	if (shown <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				left: centre.x + pop.slot.x - MINI.width / 2,
				top: centre.y + pop.slot.y - MINI.height / 2,
				opacity: shown,
				scale: String(interpolate(shown, [0, 1], [0.6, 1])),
			}}
		>
			<MiniCall seed={pop.slot.id} />
		</div>
	);
}

/**
 * The call that shrank from the big one: alone in the centre at first, then rising to its
 * place as the hub forms (the top of the middle ring in landscape, the nearest call up and to
 * the right in portrait).
 */
function Lead() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const { lead } = CROWDS[format];
	const centre = CENTRES[format];
	if (!lead || frame < handover.in.from) return null;

	const shown = interpolate(frame, [handover.in.from, handover.in.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const risen = interpolate(frame, [rise.from, rise.to], [0, 1], { ...clamp, easing: glide });

	return (
		<div
			style={{
				position: "absolute",
				left: centre.x + lead.x * risen - MINI.width / 2,
				top: centre.y + lead.y * risen - MINI.height / 2,
				opacity: shown,
				scale: String(interpolate(risen, [0, 1], [ALONE, 1]) * (0.92 + 0.08 * shown)),
			}}
		>
			<MiniCall seed={lead.id} />
		</div>
	);
}

type Line = { from: { x: number; y: number }; to: { x: number; y: number } };

/** Where a spoke runs: from the edge of the centre circle to the edge of the call's tile. */
function line({ slot, format }: { slot: Slot; format: Format }): Line {
	const centre = CENTRES[format];
	const length = Math.hypot(slot.x, slot.y);
	const dx = slot.x / length;
	const dy = slot.y / length;
	const inside = Math.min(
		MINI.width / 2 / Math.max(Math.abs(dx), 0.001),
		MINI.height / 2 / Math.max(Math.abs(dy), 0.001),
	);
	const start = HUBS[format].size / 2;
	const end = length - inside;
	return {
		from: { x: centre.x + dx * start, y: centre.y + dy * start },
		to: { x: centre.x + dx * end, y: centre.y + dy * end },
	};
}

/**
 * Thin hairlines from the centre to every call, each drawn out just before its call pops in,
 * and never before the centre itself.
 */
function Spokes() {
	const format = useFormat();

	return (
		<svg
			width={FRAMES[format].width}
			height={FRAMES[format].height}
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			<SpokeLead />
			{POPS[format].map((pop) => (
				<Spoke
					key={pop.slot.id}
					slot={pop.slot}
					at={Math.max(pop.at - 2, centred())}
				/>
			))}
		</svg>
	);
}

/** The lead call's spoke, drawn once it has risen into place. */
function SpokeLead() {
	const { lead } = CROWDS[useFormat()];
	if (!lead) return null;
	return (
		<Spoke
			slot={lead}
			at={rise.to - 4}
		/>
	);
}

/**
 * A spoke's colour: a light tint of grey, since the plain hairline grey all but vanishes on
 * the canvas at 2 px.
 */
function spoke(): string {
	return `${color("faint")}80`;
}

/** One spoke, growing out from the centre. */
function Spoke({ slot, at }: { slot: Slot; at: number }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const drawn = interpolate(frame, [at, at + POP], [0, 1], { ...clamp, easing: glide });
	if (drawn <= 0) return null;

	const { from, to } = line({ slot, format });
	return (
		<line
			x1={from.x}
			y1={from.y}
			x2={from.x + (to.x - from.x) * drawn}
			y2={from.y + (to.y - from.y) * drawn}
			stroke={spoke()}
			strokeWidth={2}
		/>
	);
}

/**
 * A few small blue dots running out along the inner spokes once every call is live: the
 * interviewer is busy in all of them.
 */
function Pulses() {
	const format = useFormat();

	return (
		<svg
			width={FRAMES[format].width}
			height={FRAMES[format].height}
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			{CROWDS[format].pulses.map((slot) => (
				<Pulse
					key={slot.id}
					slot={slot}
				/>
			))}
		</svg>
	);
}

/** One dot, running out from the centre to its call again and again, at its own offset. */
function Pulse({ slot }: { slot: Slot }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const since = frame - beats.full - Math.floor((random(`${slot.id}-pulse`) * PULSE) / 2);
	if (since < 0) return null;

	const along = (since % PULSE) / PULSE;
	const { from, to } = line({ slot, format });
	const opacity = interpolate(along, [0, 0.2, 0.8, 1], [0, 1, 1, 0], clamp);

	return (
		<circle
			cx={from.x + (to.x - from.x) * along}
			cy={from.y + (to.y - from.y) * along}
			r={6}
			fill={color("link")}
			opacity={opacity}
		/>
	);
}

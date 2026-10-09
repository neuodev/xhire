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
	CENTRE,
	HUB,
	LEAD,
	MINI,
	PULSES,
	SLOTS,
	type Slot,
} from "@/projects/explainer/components/interviews/layout";
import { MiniCall } from "@/projects/explainer/components/interviews/mini";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { Mark } from "@/shared/brand";
import { color } from "@/shared/theme";

// The small call rises from the centre to its place in the hub over these frames.
const rise = { from: beats.hub - 2, to: beats.hub + 10 };

// Every other call pops in this soon after the one before it, from the centre outwards, so
// the last is in by "الوقت".
const STAGGER = 0.4;

const POP = 6;

type Pop = { slot: Slot; at: number };

// The calls that pop in around the small one, each with the frame it starts.
const POPS: Pop[] = SLOTS.filter((slot) => slot.id !== LEAD?.id).map((slot, order) => ({
	slot,
	at: beats.hub + 2 + order * STAGGER,
}));

// A dot of activity takes this many frames to run out along a spoke.
const PULSE = 24;

// The hub: the Xhire interviewer in the centre, joined by spokes to dozens of live calls.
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

// How far a call has popped in, 0 to 1, without overshoot.
function usePop(at: number): number {
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	return spring({ frame: frame - at, fps, config: { damping: 200 }, durationInFrames: POP });
}

// The centre grows in once the small call has risen clear of it.
const CENTRED = beats.hub + 5;

// The Xhire interviewer at the centre, an ink circle with the white mark.
function Centre() {
	const shown = usePop(CENTRED);
	if (shown <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				left: CENTRE.x - HUB.size / 2,
				top: CENTRE.y - HUB.size / 2,
				width: HUB.size,
				height: HUB.size,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				borderRadius: "50%",
				background: color("ink"),
				scale: String(shown),
			}}
		>
			<Mark
				height={HUB.mark}
				inverted
			/>
		</div>
	);
}

// The calls around the centre, popping in as a wave.
function Calls() {
	return POPS.map((pop) => (
		<Call
			key={pop.slot.id}
			pop={pop}
		/>
	));
}

// One call in its place on a ring.
function Call({ pop }: { pop: Pop }) {
	const shown = usePop(pop.at);
	if (shown <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				left: CENTRE.x + pop.slot.x - MINI.width / 2,
				top: CENTRE.y + pop.slot.y - MINI.height / 2,
				opacity: shown,
				scale: String(interpolate(shown, [0, 1], [0.6, 1])),
			}}
		>
			<MiniCall seed={pop.slot.id} />
		</div>
	);
}

// The call that shrank from the big one: alone in the centre at first, then rising to the top
// of the middle ring as the hub forms.
function Lead() {
	const frame = useCurrentFrame();
	if (!LEAD || frame < handover.in.from) return null;

	const shown = interpolate(frame, [handover.in.from, handover.in.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const risen = interpolate(frame, [rise.from, rise.to], [0, 1], { ...clamp, easing: glide });

	return (
		<div
			style={{
				position: "absolute",
				left: CENTRE.x + LEAD.x * risen - MINI.width / 2,
				top: CENTRE.y + LEAD.y * risen - MINI.height / 2,
				opacity: shown,
				scale: String(interpolate(risen, [0, 1], [ALONE, 1]) * (0.92 + 0.08 * shown)),
			}}
		>
			<MiniCall seed={LEAD.id} />
		</div>
	);
}

type Line = { from: { x: number; y: number }; to: { x: number; y: number } };

// Where a spoke runs: from the edge of the centre circle to the edge of the call's tile.
function line(slot: Slot): Line {
	const length = Math.hypot(slot.x, slot.y);
	const dx = slot.x / length;
	const dy = slot.y / length;
	const inside = Math.min(
		MINI.width / 2 / Math.max(Math.abs(dx), 0.001),
		MINI.height / 2 / Math.max(Math.abs(dy), 0.001),
	);
	const start = HUB.size / 2;
	const end = length - inside;
	return {
		from: { x: CENTRE.x + dx * start, y: CENTRE.y + dy * start },
		to: { x: CENTRE.x + dx * end, y: CENTRE.y + dy * end },
	};
}

// Thin hairlines from the centre to every call, each drawn out just before its call pops in,
// and never before the centre itself.
function Spokes() {
	return (
		<svg
			width={1920}
			height={1080}
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			<SpokeLead />
			{POPS.map((pop) => (
				<Spoke
					key={pop.slot.id}
					slot={pop.slot}
					at={Math.max(pop.at - 2, CENTRED)}
				/>
			))}
		</svg>
	);
}

// The lead call's spoke, drawn once it has risen into place.
function SpokeLead() {
	if (!LEAD) return null;
	return (
		<Spoke
			slot={LEAD}
			at={rise.to - 4}
		/>
	);
}

// A spoke's colour: a light tint of grey, since the plain hairline grey all but vanishes on
// the canvas at 2 px.
const SPOKE = `${color("faint")}80`;

// One spoke, growing out from the centre.
function Spoke({ slot, at }: { slot: Slot; at: number }) {
	const frame = useCurrentFrame();
	const drawn = interpolate(frame, [at, at + POP], [0, 1], { ...clamp, easing: glide });
	if (drawn <= 0) return null;

	const { from, to } = line(slot);
	return (
		<line
			x1={from.x}
			y1={from.y}
			x2={from.x + (to.x - from.x) * drawn}
			y2={from.y + (to.y - from.y) * drawn}
			stroke={SPOKE}
			strokeWidth={2}
		/>
	);
}

// A few small blue dots running out along the inner spokes once every call is live: the
// interviewer is busy in all of them.
function Pulses() {
	return (
		<svg
			width={1920}
			height={1080}
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			{PULSES.map((slot) => (
				<Pulse
					key={slot.id}
					slot={slot}
				/>
			))}
		</svg>
	);
}

// One dot, running out from the centre to its call again and again, at its own offset.
function Pulse({ slot }: { slot: Slot }) {
	const frame = useCurrentFrame();
	const since = frame - beats.full - Math.floor((random(`${slot.id}-pulse`) * PULSE) / 2);
	if (since < 0) return null;

	const along = (since % PULSE) / PULSE;
	const { from, to } = line(slot);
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

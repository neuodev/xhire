import { Easing, interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Chip } from "@/projects/explainer/components/cheaters/chip";
import { panel } from "@/projects/explainer/components/cheaters/layout";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { LucideSparkles } from "@/shared/icons";
import { color, radius } from "@/shared/theme";

const { width: W, height: H } = panel;

// The outline's head centre in the panel: the 48-unit drawing is centred at `panel.avatar` px,
// and its head sits at y 19 of 48.
const HEAD_Y = (H - panel.avatar) / 2 + (19 / 48) * panel.avatar;
const SPARKLE = 56;
const CHIP = { inset: 24 };

// The candidate's photo as a sticker on the card. Its bottom corner folds back, then the whole
// sticker lifts away, and nobody is behind it.
export function Peel() {
	return (
		<div
			style={{
				position: "relative",
				width: W,
				height: H,
				flexShrink: 0,
			}}
		>
			<Nobody />
			<Sticker />
		</div>
	);
}

// What the photo covered: an empty dashed outline where a person should be, with AI's sparkle
// where the face was, and an "AI" chip in the corner that folds back first, so the peel
// uncovers it as Ahmed says "الـ AI".
function Nobody() {
	return (
		<>
			<Outline />
			<Sparkle />
			<div style={{ position: "absolute", left: CHIP.inset, bottom: CHIP.inset }}>
				<Chip
					icon={LucideSparkles}
					label="AI"
					at={0}
				/>
			</div>
		</>
	);
}

// The sparkle inside the outline's head.
function Sparkle() {
	return (
		<LucideSparkles
			size={SPARKLE}
			color={color("error")}
			style={{
				position: "absolute",
				left: W / 2 - SPARKLE / 2,
				top: HEAD_Y - SPARKLE / 2,
			}}
		/>
	);
}

function Outline() {
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: color("hairline-soft"),
				borderRadius: radius("sm"),
			}}
		>
			<svg
				width={panel.avatar}
				height={panel.avatar}
				viewBox="0 0 48 48"
				aria-hidden
			>
				<circle
					cx="24"
					cy="19"
					r="8"
					fill="none"
					stroke={color("faint")}
					strokeWidth="0.6"
					strokeDasharray="2 1.6"
				/>
				<path
					d="M8 42c2.5-8 9-12 16-12s13.5 4 16 12"
					fill="none"
					stroke={color("faint")}
					strokeWidth="0.6"
					strokeDasharray="2 1.6"
					strokeLinecap="round"
				/>
			</svg>
		</div>
	);
}

// The photo itself, clipped where its corner has folded, with the fold drawn over it.
function Sticker() {
	const frame = useCurrentFrame();
	const fold = interpolate(frame, [beat.fold.from, beat.fold.to], [0, panel.fold], {
		...clamp,
		easing: glide,
	});
	const lift = interpolate(frame, [beat.lift.from, beat.lift.to], [0, 1], {
		...clamp,
		easing: Easing.in(Easing.cubic),
	});
	if (lift >= 1) return null;

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				opacity: 1 - lift,
				translate: `${-40 * lift}px ${-120 * lift}px`,
				rotate: `${-10 * lift}deg`,
			}}
		>
			<Face fold={fold} />
			<Flap fold={fold} />
		</div>
	);
}

// The front of the sticker: the person, minus the folded corner.
function Face({ fold }: { fold: number }) {
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: color("hairline-soft"),
				borderRadius: radius("sm"),
				clipPath: `polygon(0px 0px, ${W}px 0px, ${W}px ${H}px, ${fold}px ${H}px, 0px ${H - fold}px)`,
			}}
		>
			<Avatar
				size={panel.avatar}
				shade={2}
			/>
		</div>
	);
}

// The back of the folded corner: the cut-off triangle mirrored over the fold line.
function Flap({ fold }: { fold: number }) {
	if (fold <= 0) return null;

	return (
		<svg
			width={W}
			height={H}
			viewBox={`0 0 ${W} ${H}`}
			style={{ position: "absolute", inset: 0, overflow: "visible" }}
			aria-hidden
		>
			<polygon
				points={`0,${H - fold} ${fold},${H} ${fold},${H - fold}`}
				fill={color("canvas-elevated")}
				stroke={color("hairline")}
				strokeWidth="2"
				strokeLinejoin="round"
			/>
		</svg>
	);
}

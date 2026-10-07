import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { ArabicLogo } from "@/projects/explainer/components/brand";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/pipeline/beats";
import { arabic } from "@/projects/explainer/components/type";
import { color, radius, space, text } from "@/shared/theme";

const LOGO = 120;
const BUTTON = 88;
const ADDRESS = 56;
const GAP = { button: space("xl"), address: space("md") };

// How far the logo starts below its place: centred alone, it rises to make room for the
// button and the address under it.
const DROP = (GAP.button + BUTTON + GAP.address + ADDRESS) / 2;

// The end card: the mesh bloom opens behind the Arabic logo, then the waitlist button and the
// address. It holds to the last frame.
export function End() {
	const frame = useCurrentFrame();
	if (frame < beats.bloom) return null;

	return (
		<AbsoluteFill>
			<Bloom />
			<AbsoluteFill
				style={{
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Logo />
				<Button />
				<Address />
			</AbsoluteFill>
		</AbsoluteFill>
	);
}

type Field = {
	id: string;
	token: string;
	x: number;
	y: number;
	width: number;
	height: number;
	alpha: number;
};

// DESIGN.md's mesh gradient: soft, overlapping fields of the brand accents around the logo,
// each fading to nothing at its edge, so the bloom never shows a border.
const FIELDS: Field[] = [
	{
		id: "blue",
		token: "gradient-develop-start",
		x: 820,
		y: 470,
		width: 840,
		height: 520,
		alpha: 0.26,
	},
	{ id: "cyan", token: "cyan", x: 640, y: 590, width: 720, height: 460, alpha: 0.34 },
	{ id: "violet", token: "violet", x: 1100, y: 480, width: 800, height: 500, alpha: 0.22 },
	{ id: "pink", token: "pink", x: 1290, y: 600, width: 680, height: 440, alpha: 0.18 },
	{ id: "amber", token: "warning", x: 980, y: 690, width: 840, height: 400, alpha: 0.26 },
];

const CENTRE = { x: 960, y: 540 };

// The bloom opens slowly: the fields spread out from the centre and come up together.
function Bloom() {
	const frame = useCurrentFrame();
	const open = interpolate(frame, [beats.bloom, beats.bloom + 70], [0, 1], {
		...clamp,
		easing: glide,
	});

	return (
		<svg
			width={1920}
			height={1080}
			viewBox="0 0 1920 1080"
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			<defs>
				{FIELDS.map((field) => (
					<Fade
						key={field.id}
						field={field}
					/>
				))}
			</defs>
			{FIELDS.map((field) => (
				<Glow
					key={field.id}
					field={field}
					open={open}
				/>
			))}
		</svg>
	);
}

// A field's colour, full at the middle and gone at the edge.
function Fade({ field }: { field: Field }) {
	const tone = color(field.token);

	return (
		<radialGradient id={`pipeline-bloom-${field.id}`}>
			<stop
				offset="0"
				stopColor={tone}
				stopOpacity={field.alpha}
			/>
			<stop
				offset="0.55"
				stopColor={tone}
				stopOpacity={field.alpha * 0.45}
			/>
			<stop
				offset="1"
				stopColor={tone}
				stopOpacity={0}
			/>
		</radialGradient>
	);
}

// One field of the bloom, drifting out from the centre as it opens.
function Glow({ field, open }: { field: Field; open: number }) {
	const spread = 0.5 + 0.5 * open;
	const size = 0.7 + 0.3 * open;

	return (
		<ellipse
			cx={CENTRE.x + (field.x - CENTRE.x) * spread}
			cy={CENTRE.y + (field.y - CENTRE.y) * spread}
			rx={(field.width / 2) * size}
			ry={(field.height / 2) * size}
			fill={`url(#pipeline-bloom-${field.id})`}
			opacity={open}
		/>
	);
}

// The Arabic logo: in at the centre, then up to make room as the button arrives.
function Logo() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.logo, frames: 16 });
	const rise = interpolate(frame, [beats.button, beats.button + 20], [0, 1], {
		...clamp,
		easing: glide,
	});

	return (
		<ArabicLogo
			height={LOGO}
			style={{
				opacity: shown,
				scale: 0.96 + 0.04 * shown,
				translate: `0 ${DROP * (1 - rise)}px`,
			}}
		/>
	);
}

// The call to action, DESIGN.md's primary pill, rising in on "سجل".
function Button() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.button, frames: 16 });

	return (
		<div
			style={{
				...arabic("button-lg"),
				marginTop: GAP.button,
				height: BUTTON,
				paddingInline: space("2xl"),
				display: "flex",
				alignItems: "center",
				borderRadius: radius("pill"),
				background: color("primary"),
				color: color("on-primary"),
				fontWeight: 500,
				opacity: shown,
				translate: `0 ${(1 - shown) * 24}px`,
			}}
		>
			سجّل في الـ waitlist
		</div>
	);
}

// The address, under the button, on "xhire.net".
function Address() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.address, frames: 14 });

	return (
		<div
			style={{
				...text("heading-md"),
				direction: "ltr",
				marginTop: GAP.address,
				height: ADDRESS,
				color: color("body"),
				opacity: shown,
				translate: `0 ${(1 - shown) * 12}px`,
			}}
		>
			xhire.net
		</div>
	);
}

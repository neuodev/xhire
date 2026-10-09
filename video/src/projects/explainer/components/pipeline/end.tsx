import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/pipeline/beats";
import { ArabicLogo } from "@/shared/brand";
import { color, radius, space, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

const LOGO = 120;
const BUTTON = 88;
const ADDRESS = 56;
const GAP = { button: space("xl"), address: space("md") };

// The discount tag sits inside the button, inset on every side by `INSET`: 88 - 2 x 12 = 64
// tall. It opens to at most `REACH` px, just wider than its own (about 216 px with its gap), so
// it shows whole and its opening is not cut short.
const INSET = 12;
const DISCOUNT = BUTTON - 2 * INSET;
const REACH = 240;

// The end card, three lines only: the mesh bloom opens behind the Arabic logo, then the
// waitlist button, which opens a discount tag inside itself on "خصم", and the address under
// it. It holds to the last frame.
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

// DESIGN.md's mesh gradient: soft fields of the brand accents in one band behind the card,
// cyan to blue to violet to pink from left to right, so neighbours blend into each other
// cleanly. Amber is left out: laid over cyan and pink it mixes to a muddy brown.
const FIELDS: Field[] = [
	{ id: "cyan", token: "cyan", x: 600, y: 560, width: 760, height: 460, alpha: 0.32 },
	{
		id: "blue",
		token: "gradient-develop-start",
		x: 820,
		y: 500,
		width: 820,
		height: 500,
		alpha: 0.22,
	},
	{ id: "violet", token: "violet", x: 1100, y: 520, width: 820, height: 500, alpha: 0.2 },
	{ id: "pink", token: "pink", x: 1320, y: 580, width: 720, height: 440, alpha: 0.16 },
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

// The Arabic logo, in its final place from the start: the card's lines fill in under it, so
// nothing on the card ever moves into anything else.
function Logo() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.logo, frames: 16 });

	return (
		<ArabicLogo
			height={LOGO}
			style={{
				opacity: shown,
				scale: 0.96 + 0.04 * shown,
			}}
		/>
	);
}

// The call to action, DESIGN.md's primary pill, rising in on "سجل", once the logo is in place.
// On "خصم" its end padding gives way to the discount tag, so the offer reads as part of signing
// up rather than one more line.
function Button() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.button, frames: 14 });
	const offer = progress({ frame, at: beats.discount, frames: 16 });

	return (
		<div
			style={{
				...arabic("button-lg"),
				marginTop: GAP.button,
				height: BUTTON,
				boxSizing: "border-box",
				paddingInlineStart: space("2xl"),
				paddingInlineEnd: space("2xl") + (INSET - space("2xl")) * offer,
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
			<Discount offer={offer} />
		</div>
	);
}

// The address, under the button, on "إكس هاير دوت نت".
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

// The waitlist discount, a white tag at the button's end with ink type: the button inverted, so
// the offer stands out inside it while the card stays ink on white, as DESIGN.md keeps every
// control (its only colour is the mesh behind). It opens from nothing by widening its clip, so the button grows
// evenly about the centre and nothing else on the card moves.
function Discount({ offer }: { offer: number }) {
	return (
		<div
			style={{
				maxWidth: REACH * offer,
				overflow: "hidden",
				opacity: offer,
			}}
		>
			<div
				style={{
					...arabic("button-lg"),
					marginInlineStart: space("sm"),
					height: DISCOUNT,
					paddingInline: space("md"),
					display: "flex",
					alignItems: "center",
					borderRadius: radius("pill"),
					background: color("canvas-elevated"),
					color: color("ink"),
					fontWeight: 500,
					whiteSpace: "nowrap",
					// A flex row drops the space between its text and the number, so the gap keeps it.
					gap: space("xxs"),
				}}
			>
				خصم<span style={{ direction: "ltr", unicodeBidi: "isolate" }}>20%</span>
			</div>
		</div>
	);
}

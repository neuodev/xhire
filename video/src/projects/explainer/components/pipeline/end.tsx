import type { CSSProperties } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { beats, EMAIL, ENTER } from "@/projects/explainer/components/pipeline/beats";
import { type Format, FRAMES, SAFE_CENTRE, useFormat } from "@/projects/explainer/format";
import { currentLanguage, pick, prose } from "@/projects/explainer/language";
import { ArabicLogo, Logo as Wordmark } from "@/shared/brand";
import { border, color, radius, space, text } from "@/shared/theme";

/**
 * The card follows the waitlist page (xhire.net/join): a headline, a small line under it, then
 * a rounded email field and a button of the same size under it. The page's LinkedIn field is
 * left out.
 */

/** The logo's height in px. */
const LOGO = 96;

/**
 * The email field and the button, the same rounded pill, 560 by 64 px: 672 px wide at the
 * portrait card's 1.2, inside the safe zone's 800.
 */
const CONTROL = { width: 560, height: 64 };

/** The caret's size while the email types, in px: a 3 px bar as tall as the text. */
const CARET = { width: 3, height: 32 };

/**
 * The space above each line under the logo, in px: the offer 48, the address 16 (it belongs
 * to the offer), the field 48, the button 16 (it belongs to the field).
 */
const GAP = { offer: space("lg"), address: space("xs"), field: space("lg"), button: space("xs") };

/**
 * The button's press: down to 96% of its size in 3 frames, back in 6.
 *   press 170 → 1 at 170, 0.96 at 173, 1 at 179
 */
const PRESS = { depth: 0.04, down: 3, up: 6 };

/**
 * The end card, the waitlist page as one piece. Once the river has cleared, the mesh bloom
 * opens and the whole card comes in at once, top to bottom: the logo, the offer, the address,
 * the email field showing its placeholder, the button. Then only the sign-up moves: on "سجل"
 * ("Join") galal@xhire.net types into the field, and at the end of "waitlist" the button
 * presses. It holds still to the last frame while the voice says the offer.
 */
export function End() {
	const frame = useCurrentFrame();
	const format = useFormat();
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
					translate: `0 ${CENTRES[format].y - FRAMES[format].height / 2}px`,
					scale: CARD[format],
				}}
			>
				<Logo />
				<Offer />
				<Address />
				<Field />
				<Button />
			</AbsoluteFill>
			<Blackout />
		</AbsoluteFill>
	);
}

/** How long the fade to black takes, in frames: one second. */
const FADE = 30;

/**
 * The film's close: once the voice has ended, the frame fades to black in one second and holds
 * there to the last frame.
 *   Arabic: black from scene frame 212 to 242, held to 264
 */
function Blackout() {
	const frame = useCurrentFrame();
	const dark = interpolate(frame, [beats.fade, beats.fade + FADE], [0, 1], clamp);
	return <AbsoluteFill style={{ background: color("black"), opacity: dark }} />;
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

/**
 * DESIGN.md's mesh gradient: soft fields of the brand accents in one band behind the card,
 * cyan to blue to violet to pink from left to right, so neighbours blend into each other
 * cleanly. Amber is left out: laid over cyan and pink it mixes to a muddy brown.
 */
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

/**
 * Where the card and its bloom centre: the frame's middle in landscape, the safe zone's in
 * portrait (x 540, y 750, so the card lifts 210 px above the frame's middle, clear of the
 * apps' captions and buttons).
 */
const CENTRES: Record<Format, { x: number; y: number }> = {
	landscape: { x: 960, y: 540 },
	portrait: SAFE_CENTRE,
};
const CENTRE = CENTRES.landscape;

/**
 * How large the card is drawn. Portrait grows it by a fifth so it fills more of the narrow
 * frame: the logo, 588 px wide, becomes 706, inside the safe zone's 800 with 47 px to spare
 * on each side. The bloom grows with it (Glow).
 */
const CARD: Record<Format, number> = { landscape: 1, portrait: 1.2 };

/**
 * Portrait pulls the band of fields in towards the middle (NARROW) and slims each field
 * (SLIM), keeping their heights, so the four colours still sit side by side behind the card.
 * Example: the cyan field, 760 wide at x 600, becomes 760 x 0.7 = 532 wide at
 * x 540 + (600 - 960) x 0.5 = 360.
 */
const NARROW = 0.5;
/** How much portrait slims each field, keeping its height. */
const SLIM = 0.7;

function placed({ field, format }: { field: Field; format: Format }): Field {
	if (format === "landscape") return field;
	const centre = CENTRES.portrait;
	return {
		...field,
		x: centre.x + (field.x - CENTRE.x) * NARROW,
		y: centre.y + (field.y - CENTRE.y),
		width: field.width * SLIM,
	};
}

/** The bloom opens slowly: the fields spread out from the centre and come up together. */
function Bloom() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const { width, height } = FRAMES[format];
	const open = interpolate(frame, [beats.bloom, beats.bloom + 70], [0, 1], {
		...clamp,
		easing: glide,
	});

	return (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${width} ${height}`}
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
					field={placed({ field, format })}
					centre={CENTRES[format]}
					open={open}
					grow={CARD[format]}
				/>
			))}
		</svg>
	);
}

/** A field's colour, full at the middle and gone at the edge. */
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

/** One field of the bloom, drifting out from the centre as it opens. */
type GlowProps = { field: Field; centre: { x: number; y: number }; open: number; grow: number };

function Glow({ field, centre, open, grow }: GlowProps) {
	const spread = (0.5 + 0.5 * open) * grow;
	const size = (0.7 + 0.3 * open) * grow;

	return (
		<ellipse
			cx={centre.x + (field.x - centre.x) * spread}
			cy={centre.y + (field.y - centre.y) * spread}
			rx={(field.width / 2) * size}
			ry={(field.height / 2) * size}
			fill={`url(#pipeline-bloom-${field.id})`}
			opacity={open}
		/>
	);
}

/**
 * The style of the card's line `order` (0 the logo, 4 the button) as the card comes in.
 *   order 2 at card + 2 x 2 + 7 → halfway in: about half faded in, 8 px below its place
 */
function useEntrance(order: number): CSSProperties {
	const frame = useCurrentFrame();
	const at = beats.card + order * ENTER.stagger;
	const shown = progress({ frame, at, frames: ENTER.frames });
	return { opacity: shown, translate: `0 ${(1 - shown) * ENTER.rise}px` };
}

/** The logo in the film's language: the Arabic one, or the default Xhire one in English. */
function Logo() {
	const style = useEntrance(0);

	if (currentLanguage() === "en") {
		return (
			<Wordmark
				height={LOGO}
				style={style}
			/>
		);
	}
	return (
		<ArabicLogo
			height={LOGO}
			style={style}
		/>
	);
}

/** The offer, the card's headline under the logo. */
function Offer() {
	return (
		<div
			style={{
				...prose("heading-lg"),
				marginTop: GAP.offer,
				color: color("ink"),
				...useEntrance(1),
			}}
		>
			{pick({ ar: "أوّل وظيفة علينا", en: "First job on us" })}
		</div>
	);
}

/**
 * The email field, a raised pill with a hairline as on the waitlist page. The email reads left
 * to right from the field's left edge in either language.
 */
function Field() {
	return (
		<div
			style={{
				marginTop: GAP.field,
				width: CONTROL.width,
				height: CONTROL.height,
				direction: "ltr",
				boxSizing: "border-box",
				paddingInline: space("md"),
				display: "flex",
				alignItems: "center",
				borderRadius: radius("pill"),
				background: color("canvas-elevated"),
				border: border(),
				...useEntrance(3),
			}}
		>
			<Email />
		</div>
	);
}

/**
 * The field's text: the email as a faint placeholder until typing starts, then typed in ink a
 * letter a frame from `beats.typed`, with a caret after it until the last letter is in.
 *   before typed → "galal@xhire.net" faint;  typed + 5 → "galal|";  typed + 15 → "galal@xhire.net"
 */
function Email() {
	const frame = useCurrentFrame();
	const letters = Math.max(0, Math.min(EMAIL.length, frame - beats.typed));
	if (letters === 0) return <Placeholder />;

	return (
		<div
			style={{
				...text("body-md"),
				display: "flex",
				alignItems: "center",
				color: color("ink"),
			}}
		>
			{EMAIL.slice(0, letters)}
			<Caret typing={letters < EMAIL.length} />
		</div>
	);
}

/** The empty field's placeholder, a sample of what goes in it, as on the waitlist page. */
function Placeholder() {
	return <div style={{ ...text("body-md"), color: color("faint") }}>{EMAIL}</div>;
}

/** The text caret after the letters typed so far; nothing once the email is in. */
function Caret({ typing }: { typing: boolean }) {
	if (!typing) return null;
	return (
		<div
			style={{
				width: CARET.width,
				height: CARET.height,
				marginInlineStart: CARET.width,
				background: color("ink"),
			}}
		/>
	);
}

/**
 * The call to action, the primary pill as wide as the field above it. It presses once the
 * email is in, at the end of "waitlist", as if sent.
 */
function Button() {
	const frame = useCurrentFrame();
	const pressed = interpolate(
		frame,
		[beats.press, beats.press + PRESS.down, beats.press + PRESS.down + PRESS.up],
		[1, 1 - PRESS.depth, 1],
		{ ...clamp, easing: glide },
	);
	const entrance = useEntrance(4);

	return (
		<div
			style={{
				...prose("button-md"),
				marginTop: GAP.button,
				width: CONTROL.width,
				height: CONTROL.height,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				borderRadius: radius("pill"),
				background: color("primary"),
				color: color("on-primary"),
				...entrance,
				scale: pressed,
			}}
		>
			{pick({ ar: "سجّل في الـ waitlist", en: "Join the waitlist" })}
		</div>
	);
}

/**
 * The address, the small line under the offer where the page has its own: the page where the
 * email goes.
 */
function Address() {
	return (
		<div
			style={{
				...text("body-md"),
				direction: "ltr",
				marginTop: GAP.address,
				color: color("body"),
				...useEntrance(2),
			}}
		>
			xhire.net/join
		</div>
	);
}

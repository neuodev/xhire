import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { beats, TRAVEL } from "@/projects/explainer/components/call/beats";
import { CV_PARTS, PAD, useLayout } from "@/projects/explainer/components/call/layout";
import {
	CLAIMS,
	type Claim,
	candidate,
	FOUND,
	type Verdict,
} from "@/projects/explainer/components/call/people";
import { Card } from "@/projects/explainer/components/card";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { pick, prose } from "@/projects/explainer/language";
import { LucideCheck } from "@/shared/icons";
import { color, radius, space, text } from "@/shared/theme";

/** The CV opens this many frames after "بيعمله", just after the call beside it. */
const OPENS = 12;

/**
 * The focused candidate's CV, right of the call (under it in portrait): who they are, then their claims. Each claim
 * the call reaches turns blue if it holds up, or amber with what the call found if it does not.
 */
export function Resume() {
	const frame = useCurrentFrame();
	const { cv } = useLayout();
	const shown = progress({ frame, at: beats.focus + OPENS, frames: 10 });
	if (shown <= 0) return null;

	return (
		<Card
			lifted
			style={{
				position: "absolute",
				left: cv.left,
				top: cv.top + 16 * (1 - shown),
				width: cv.width,
				height: cv.height,
				padding: 0,
				boxSizing: "border-box",
				opacity: shown,
			}}
		>
			<Header />
			<Divider />
			{CLAIMS.map((claim, index) => (
				<Line
					key={claim.label}
					claim={claim}
					index={index}
				/>
			))}
		</Card>
	);
}

/** The candidate's face, name and role, centred above the divider (on the right, in Arabic). */
function Header() {
	const person = candidate();
	const { cv } = useLayout();

	return (
		<div
			style={{
				position: "absolute",
				top: 0,
				left: PAD,
				right: PAD,
				height: cv.divider,
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
			}}
		>
			<Avatar
				size={CV_PARTS.avatar}
				shade={person.shade}
				ring="link"
			/>
			<div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
				<div style={{ ...prose("heading-md"), color: color("ink") }}>{person.name}</div>
				<div style={{ ...text("body-md"), direction: "ltr", color: color("mute") }}>
					{person.role}
				</div>
			</div>
		</div>
	);
}

function Divider() {
	const { cv } = useLayout();

	return (
		<div
			style={{
				position: "absolute",
				top: cv.divider - 1,
				left: PAD,
				right: PAD,
				height: 2,
				background: color("hairline"),
			}}
		/>
	);
}

/**
 * How far a claim's verdict has come in, 0 to 1: from the moment its dot lands. A claim the
 * call has not reached stays at 0.
 */
function verdict({ frame, claim }: { frame: number; claim: Claim }): number {
	if (claim.asked === null) return 0;
	return progress({ frame, at: claim.asked + TRAVEL, frames: 6 });
}

/**
 * One claim: shaded while the call asks about it, its text at the start and its status badge
 * at the end (text right and badge left in Arabic, the other way in English), with what the
 * call found beside the badge when the claim is inflated. The claims are English, so the line
 * stays left to right and English reverses its order instead.
 */
function Line({ claim, index }: { claim: Claim; index: number }) {
	const frame = useCurrentFrame();
	const { cv } = useLayout();
	const done = verdict({ frame, claim });
	const centre = cv.claim.first + index * cv.claim.pitch;

	return (
		<div
			style={{
				position: "absolute",
				left: PAD / 2,
				right: PAD / 2,
				top: centre - cv.claim.height / 2,
				height: cv.claim.height,
				boxSizing: "border-box",
				padding: `0 ${PAD / 2}px`,
				display: "flex",
				direction: "ltr",
				flexDirection: pick({ ar: "row", en: "row-reverse" }),
				alignItems: "center",
				gap: space("xs"),
				borderRadius: radius("sm"),
				background: shade({ frame, claim }),
			}}
		>
			<Badge
				verdict={claim.verdict}
				done={done}
			/>
			<Found
				verdict={claim.verdict}
				done={done}
			/>
			<div
				style={{
					...text("body-lg"),
					fontWeight: 500,
					flex: 1,
					textAlign: pick({ ar: "right", en: "left" }),
					color: done > 0.5 ? color("ink") : color("body"),
				}}
			>
				{claim.label}
			</div>
		</div>
	);
}

/**
 * The soft grey behind the claim under question: from just before its dot leaves the voice to
 * a little after its verdict.
 */
function shade({ frame, claim }: { frame: number; claim: Claim }): string {
	if (claim.asked === null) return "transparent";
	const on = interpolate(
		frame,
		[claim.asked - 4, claim.asked, claim.asked + TRAVEL + 8, claim.asked + TRAVEL + 14],
		[0, 1, 1, 0],
		clamp,
	);
	// The colour with `on` as its alpha in hex: on 1 gives "#f2f2f2ff", on 0.5 "#f2f2f280".
	const alpha = Math.round(on * 255)
		.toString(16)
		.padStart(2, "0");
	return `${color("hairline-soft")}${alpha}`;
}

const BADGE_FILL: Record<Verdict, string> = {
	holds: "link",
	inflated: "warning",
	pending: "canvas-elevated",
};

/**
 * The claim's status: an empty circle until the call reaches it, then blue with a tick or
 * amber with an exclamation mark.
 */
function Badge({ verdict: kind, done }: { verdict: Verdict; done: number }) {
	const on = done > 0.5;
	const fill = on ? color(BADGE_FILL[kind]) : color("canvas-elevated");

	return (
		<div
			style={{
				position: "relative",
				width: CV_PARTS.badge,
				height: CV_PARTS.badge,
				flexShrink: 0,
				boxSizing: "border-box",
				borderRadius: "50%",
				background: fill,
				border: `2px solid ${on ? fill : color("faint")}`,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				scale: String(1 + 0.15 * Math.sin(done * Math.PI)),
			}}
		>
			<Glyph
				verdict={kind}
				done={done}
			/>
		</div>
	);
}

/** The tick for a claim that holds up, the exclamation mark for an inflated one, drawn in. */
function Glyph({ verdict: kind, done }: { verdict: Verdict; done: number }) {
	if (done <= 0) return null;
	if (kind === "holds") {
		return (
			<LucideCheck
				size={20}
				color={color("canvas-elevated")}
				strokeWidth={3.4}
				draw={done}
			/>
		);
	}
	if (kind === "inflated") return <Alert done={done} />;
	return null;
}

/** An exclamation mark in the shape of Lucide's, for the amber badge. */
function Alert({ done }: { done: number }) {
	return (
		<svg
			width={20}
			height={20}
			viewBox="0 0 24 24"
			fill="none"
			stroke={color("canvas-elevated")}
			strokeWidth={3.4}
			strokeLinecap="round"
			opacity={done}
			aria-hidden
		>
			<path d="M12 6v8" />
			<path d="M12 18h.01" />
		</svg>
	);
}

/** What the call found about an inflated claim, as an amber pill beside its badge. */
function Found({ verdict: kind, done }: { verdict: Verdict; done: number }) {
	if (kind !== "inflated" || done <= 0) return null;

	return (
		<div
			style={{
				...text("label-sm"),
				padding: `${space("xxs")}px ${space("xs")}px`,
				borderRadius: radius("pill"),
				background: color("warning-soft"),
				color: color("warning-deep"),
				whiteSpace: "nowrap",
				opacity: done,
				scale: String(interpolate(done, [0, 1], [0.9, 1], { ...clamp, easing: glide })),
				transformOrigin: pick({ ar: "left center", en: "right center" }),
			}}
		>
			{FOUND}
		</div>
	);
}

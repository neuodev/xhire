import type { ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { beats } from "@/projects/explainer/components/flood/beats";
import { CV, SPOTS, type Spot } from "@/projects/explainer/components/flood/layout";
import { clamp, ease } from "@/projects/explainer/components/motion";
import { useFormat } from "@/projects/explainer/format";
import { border, color, radius, space } from "@/shared/theme";

/** How long one CV takes to fly from behind the post to its place in the pile. */
const FLIGHT = 18;

/**
 * The frame a CV leaves the post: as the count passes its share of the applicants. The count
 * grows with the cube of time, so the CVs come faster and faster with it.
 */
function launch({ order, count }: { order: number; count: number }): number {
	const share = (order + 1) / count;
	return beats.count + (beats.full - beats.count) * Math.cbrt(share);
}

/**
 * The applicants' CVs spilling out from behind the post into a loose pile: beside it in
 * landscape, under it in portrait.
 */
export function Pile() {
	const spots = SPOTS[useFormat()];

	return (
		<>
			{spots.map((spot, order) => (
				<Flying
					key={spot.id}
					spot={spot}
					at={launch({ order, count: spots.length })}
				/>
			))}
		</>
	);
}

/** One CV on its way from behind the post to where it lands, then still. */
function Flying({ spot, at }: { spot: Spot; at: number }) {
	const frame = useCurrentFrame();
	if (frame < at) return null;
	const flight = interpolate(frame, [at, at + FLIGHT], [0, 1], { ...clamp, easing: ease });

	return (
		<div
			style={{
				position: "absolute",
				left: spot.x - CV.width / 2,
				top: spot.y - CV.height / 2,
				translate: `${(spot.from.x - spot.x) * (1 - flight)}px ${(spot.from.y - spot.y) * (1 - flight)}px`,
				rotate: `${spot.tilt * flight}deg`,
				scale: interpolate(flight, [0, 1], [0.85, 1], clamp),
			}}
		>
			<Resume />
		</div>
	);
}

/**
 * A CV at a glance, every one the same: the photo at the start with the name (in ink) and the
 * role under it, a hairline rule, then two short sections side by side, each with a heading:
 * experience as two lines, skills as two pills. Inside the 16 px padding and 2 px border it has
 * 164 by 84 px: the 32 px header, 8 px, the rule, 8 px, and 34 px for the sections, the taller
 * of which (heading 6, 4, line 6, 4, line 6) takes 26.
 */
function Resume() {
	return (
		<div
			style={{
				boxSizing: "border-box",
				width: CV.width,
				height: CV.height,
				padding: space("xs"),
				display: "flex",
				flexDirection: "column",
				gap: space("xs"),
				background: color("canvas-elevated"),
				border: border(),
				borderRadius: radius("md"),
			}}
		>
			<Who />
			<Bar
				width="100%"
				height={2}
				tone="hairline"
			/>
			<div style={{ display: "flex", gap: space("sm") }}>
				<Section heading={40}>
					<Bar
						width={76}
						height={6}
						tone="hairline"
					/>
					<Bar
						width={56}
						height={6}
						tone="hairline"
					/>
				</Section>
				<Section heading={32}>
					<div style={{ display: "flex", gap: 4 }}>
						<Bar
							width={28}
							height={10}
							tone="link-soft"
						/>
						<Bar
							width={22}
							height={10}
							tone="link-soft"
						/>
					</div>
				</Section>
			</div>
		</div>
	);
}

/** The photo, and beside it the name in ink and the role in grey. */
function Who() {
	return (
		<div style={{ display: "flex", alignItems: "center", gap: space("xs") }}>
			<Avatar
				size={32}
				shade={1}
			/>
			<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
				<Bar
					width={72}
					height={10}
					tone="ink"
				/>
				<Bar
					width={48}
					height={6}
					tone="mute"
				/>
			</div>
		</div>
	);
}

/** A section of the CV: a heading `heading` px wide over its content. */
function Section({ heading, children }: { heading: number; children: ReactNode }) {
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
			<Bar
				width={heading}
				height={6}
				tone="mute"
			/>
			{children}
		</div>
	);
}

/** A rounded bar standing in for a line of text, a rule or a pill. */
function Bar({ width, height, tone }: { width: number | string; height: number; tone: string }) {
	return (
		<div
			style={{
				width,
				height,
				flexShrink: 0,
				borderRadius: radius("pill"),
				background: color(tone),
			}}
		/>
	);
}

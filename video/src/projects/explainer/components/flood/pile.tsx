import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { beats } from "@/projects/explainer/components/flood/beats";
import { CV, type Spot, spots } from "@/projects/explainer/components/flood/layout";
import { clamp, ease } from "@/projects/explainer/components/motion";
import { border, color, radius, space, text } from "@/shared/theme";

// How long one CV takes to fly from behind the post to its place in the pile.
const FLIGHT = 18;

// The frame a CV leaves the post: as the count passes its share of the applicants. The count
// grows with the cube of time, so the CVs come faster and faster with it.
function launch(order: number): number {
	const share = (order + 1) / spots.length;
	return beats.count + (beats.full - beats.count) * Math.cbrt(share);
}

// The applicants' CVs spilling out from behind the post into a loose pile around it.
export function Pile() {
	return (
		<>
			{spots.map((spot, order) => (
				<Flying
					key={spot.id}
					spot={spot}
					at={launch(order)}
				/>
			))}
		</>
	);
}

// One CV on its way from behind the post to where it lands, then still.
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

// A CV at a glance: who, two lines of experience and a "CV" tag. Every one is the same.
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
				justifyContent: "space-between",
				background: color("canvas-elevated"),
				border,
				borderRadius: radius("md"),
			}}
		>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<Avatar
					size={40}
					shade={1}
				/>
				<Tag />
			</div>
			<Line width={140} />
			<Line width={96} />
		</div>
	);
}

function Line({ width }: { width: number }) {
	return (
		<div
			style={{
				width,
				height: 10,
				borderRadius: radius("pill"),
				background: color("hairline"),
			}}
		/>
	);
}

function Tag() {
	return (
		<div
			style={{
				...text("mono-eyebrow"),
				direction: "ltr",
				paddingInline: space("xxs"),
				borderRadius: radius("sm"),
				background: color("hairline-soft"),
				color: color("body"),
			}}
		>
			CV
		</div>
	);
}

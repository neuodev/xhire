import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Card } from "@/projects/explainer/components/card";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { arrival, PUSH } from "@/projects/explainer/components/screening/beats";
import { ROW, useLayout } from "@/projects/explainer/components/screening/layout";
import { PEOPLE, type Person } from "@/projects/explainer/components/screening/people";
import { prose } from "@/projects/explainer/language";
import { LogosLinkedinIcon, LucideGlobe, SimpleIconsGithub } from "@/shared/icons";
import { color, space, text } from "@/shared/theme";

/**
 * Frames after the push starts before the new row leaves the lens, so it never meets the
 * row stepping down.
 */
const DELAY = 4;
/** Frames a new row takes to travel from the lens to the column. */
const FLIGHT = 18;

/**
 * The profiles Xhire makes of each CV, stacking into a tidy column: newest on top, the others
 * stepping down and fading out at the bottom.
 */
export function Profiles() {
	return PEOPLE.map((person, order) => (
		<Profile
			key={person.name}
			person={person}
			order={order}
		/>
	));
}

/** How many rows have arrived above this one, eased, so the row steps down one slot per newcomer. */
function depth({ frame, order }: { frame: number; order: number }): number {
	return PEOPLE.slice(order + 1).reduce(
		(sum, _person, later) =>
			sum + progress({ frame, at: arrival(order + 1 + later), frames: PUSH }),
		0,
	);
}

/**
 * One profile row: it comes out of the lens growing to full size (to the left in landscape,
 * down in portrait), then steps down the column as newer rows arrive.
 */
function Profile({ person, order }: { person: Person; order: number }) {
	const frame = useCurrentFrame();
	const { lens, row, column } = useLayout();
	const start = arrival(order) + DELAY;
	if (frame < start) return null;

	const slot = column.top + depth({ frame, order }) * column.pitch;
	const faded = interpolate(slot + ROW.height, [column.fadeFrom, column.fadeTo], [1, 0], clamp);
	if (faded <= 0) return null;

	const travelled = progress({ frame, at: start, frames: FLIGHT });
	const centre = interpolate(travelled, [0, 1], [lens.x, column.x + row.width / 2]);
	// How far above its slot the row starts: level with the lens centre. That is 0 in landscape,
	// where the newest slot is already level with the lens; in portrait 606 - 52 - 804 = -250.
	const rise = lens.y - ROW.height / 2 - column.top;
	const top = slot + rise * (1 - travelled);
	const opacity = faded * interpolate(frame, [start, start + 6], [0, 1], clamp);

	return (
		<Card
			style={{
				position: "absolute",
				left: centre - row.width / 2,
				top,
				width: row.width,
				height: ROW.height,
				boxSizing: "border-box",
				padding: `0 ${space("md")}px`,
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
				opacity,
				scale: row.scale + (1 - row.scale) * travelled,
			}}
		>
			<Avatar
				size={ROW.avatar}
				shade={person.shade}
			/>
			<Identity person={person} />
			<Marks />
		</Card>
	);
}

/** The applicant's name in the film's language over their role in English. */
function Identity({ person }: { person: Person }) {
	return (
		<div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
			<div style={{ ...prose("label-sm"), color: color("ink") }}>{person.name}</div>
			<div style={{ ...text("body-sm"), direction: "ltr", color: color("mute") }}>
				{person.role}
			</div>
		</div>
	);
}

/** The sources read for this profile: GitHub, LinkedIn and the portfolio. */
function Marks() {
	return (
		<div style={{ display: "flex", alignItems: "center", gap: space("xs") }}>
			<SimpleIconsGithub
				size={ROW.mark}
				color={color("ink")}
			/>
			<LogosLinkedinIcon size={ROW.mark} />
			<LucideGlobe
				size={ROW.mark}
				color={color("ink")}
			/>
		</div>
	);
}

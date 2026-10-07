import { useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { Chip } from "@/projects/explainer/components/cheaters/chip";
import { area, grid } from "@/projects/explainer/components/cheaters/layout";
import { Reveal } from "@/projects/explainer/components/cheaters/reveal";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { progress } from "@/projects/explainer/components/motion";
import { LucideGitCommitHorizontal, SimpleIconsGithub } from "@/shared/icons";
import { color, space, text } from "@/shared/theme";

// Every day of the contribution grid, a column per week; only one day has any work.
const DAYS = Array.from({ length: grid.columns }, (_, column) =>
	Array.from({ length: grid.rows }, (_, row) => ({
		id: `week-${column}-day-${row}`,
		commit: column === grid.commit.column && row === grid.commit.row,
	})),
).flat();

type Day = (typeof DAYS)[number];

// On "project": the candidate's showcase repo, built in a single commit.
export function Repo() {
	return (
		<Reveal
			from={beat.reveal.project}
			until={beat.reveal.interview}
		>
			<Card
				lifted
				style={{ width: area.width, boxSizing: "border-box", direction: "ltr" }}
			>
				<Header />
				<div
					style={{
						...text("body-md"),
						color: color("mute"),
						marginTop: space("xxs"),
					}}
				>
					Real-time chat app with WebSockets and Redis
				</div>
				<Grid />
			</Card>
		</Reveal>
	);
}

function Header() {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: space("xs") }}>
				<SimpleIconsGithub
					size={40}
					color={color("ink")}
				/>
				<div style={{ ...text("heading-md"), color: color("ink") }}>
					<span style={{ color: color("mute") }}>omar-k / </span>
					realtime-chat
				</div>
			</div>
			<Chip
				icon={LucideGitCommitHorizontal}
				label="commit واحد"
				at={beat.flip.project + 4}
			/>
		</div>
	);
}

function Grid() {
	return (
		<div
			style={{
				marginTop: space("lg"),
				display: "grid",
				gridTemplateColumns: `repeat(${grid.columns}, ${grid.cell}px)`,
				gridTemplateRows: `repeat(${grid.rows}, ${grid.cell}px)`,
				gridAutoFlow: "column",
				gap: grid.gap,
			}}
		>
			{DAYS.map((day) => (
				<Cell
					key={day.id}
					day={day}
				/>
			))}
		</div>
	);
}

// One day: an empty square, or the repo's only commit, which lands just after "project".
function Cell({ day }: { day: Day }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beat.flip.project, frames: 6 });

	return (
		<div style={{ position: "relative", background: color("hairline-soft") }}>
			<Commit
				commit={day.commit}
				shown={shown}
			/>
		</div>
	);
}

function Commit({ commit, shown }: { commit: boolean; shown: number }) {
	if (!commit) return null;

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				background: color("ink"),
				scale: shown,
			}}
		/>
	);
}

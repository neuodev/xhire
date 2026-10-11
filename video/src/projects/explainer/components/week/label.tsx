import type { ReactNode } from "react";
import { useVideoConfig } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import type { Person } from "@/projects/explainer/components/week/data";
import { HEADED, HEADING } from "@/projects/explainer/components/week/heading";
import { BAR, type Place, toFrame, useColumns } from "@/projects/explainer/components/week/layout";
import { useFormat } from "@/projects/explainer/format";
import { color, space } from "@/shared/theme";
import { arabic } from "@/shared/type";

// The face in the label, and how far each extra face tucks under the one before.
const FACE = 48;
const TUCK = 16;

type LabelProps = {
	// Whose calendar it is: one person, or the whole team as overlapping faces.
	people: Person[];
	name: string;
	place: Place;
	opacity?: number;
};

// The calendar owner's faces and name.
//   landscape  in the account spot at the far left of the card's top bar.
//   portrait   above the card, flush with its start (right) edge, as the team scene's headings
//              sit: on a 768 px card the month and Today leave no room in the bar for four faces
//              and "الفريق".
export function Label(props: LabelProps) {
	if (useFormat() === "portrait") return <Above {...props} />;
	return <InBar {...props} />;
}

// Drawn in the frame rather than inside the scaled card, so the name stays readable when the
// card is a quarter of the frame: full size on a full card, 0.8 on a half-size one.
function InBar({ people, name, place, opacity = 1 }: LabelProps) {
	const anchor = toFrame({ place, point: { x: space("xl"), y: BAR / 2 } });
	const size = 0.6 + 0.4 * place.scale;

	return (
		<div
			style={{
				position: "absolute",
				left: anchor.x,
				top: anchor.y,
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
				transform: `translateY(-50%) scale(${size})`,
				transformOrigin: "0 50%",
				opacity,
			}}
		>
			<Faces
				people={people}
				ring={color("canvas-elevated")}
			/>
			<Name>{name}</Name>
		</div>
	);
}

// Example: the saved scene's 768 px card at x 156, scale 1, ends at 924, so on the 1080 px
// frame the label's right edge is 1080 - 924 = 156 from the frame's right, and its row sits
// 72 px above the card's top.
function Above({ people, name, place, opacity = 1 }: LabelProps) {
	const frame = useVideoConfig();
	const { width } = useColumns();

	return (
		<div
			style={{
				position: "absolute",
				right: frame.width - (place.x + width * place.scale),
				top: place.y - HEADED,
				height: HEADING.height,
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
				opacity,
			}}
		>
			<Faces
				people={people}
				ring={color("canvas")}
			/>
			<Name>{name}</Name>
		</div>
	);
}

function Name({ children }: { children: ReactNode }) {
	return (
		<div style={{ ...arabic("heading-md"), color: color("ink"), whiteSpace: "nowrap" }}>
			{children}
		</div>
	);
}

// The faces in a row, each ringed in what lies behind them (`ring`) so overlapping faces stay
// apart.
function Faces({ people, ring }: { people: Person[]; ring: string }) {
	return (
		<div style={{ display: "flex" }}>
			{people.map((person, index) => (
				<Face
					key={person.name}
					person={person}
					first={index === 0}
					ring={ring}
				/>
			))}
		</div>
	);
}

function Face({ person, first, ring }: { person: Person; first: boolean; ring: string }) {
	return (
		<div
			style={{
				display: "flex",
				marginInlineStart: first ? 0 : -TUCK,
				borderRadius: FACE,
				boxShadow: `0 0 0 4px ${ring}`,
			}}
		>
			<Avatar
				size={FACE}
				shade={person.shade}
			/>
		</div>
	);
}

import { Avatar } from "@/projects/explainer/components/avatar";
import type { Person } from "@/projects/explainer/components/week/data";
import { BAR, type Place, toFrame } from "@/projects/explainer/components/week/layout";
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

// The calendar owner's face and name, in the account spot at the far left of the top bar.
// Drawn in the frame rather than inside the scaled card, so the name stays readable when the
// card is a quarter of the frame: full size on a full card, 0.8 on a half-size one.
export function Label({ people, name, place, opacity = 1 }: LabelProps) {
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
			<Faces people={people} />
			<div style={{ ...arabic("heading-md"), color: color("ink"), whiteSpace: "nowrap" }}>
				{name}
			</div>
		</div>
	);
}

function Faces({ people }: { people: Person[] }) {
	return (
		<div style={{ display: "flex" }}>
			{people.map((person, index) => (
				<Face
					key={person.name}
					person={person}
					first={index === 0}
				/>
			))}
		</div>
	);
}

// One face, ringed in the card's white so overlapping faces stay apart.
function Face({ person, first }: { person: Person; first: boolean }) {
	return (
		<div
			style={{
				display: "flex",
				marginInlineStart: first ? 0 : -TUCK,
				borderRadius: FACE,
				boxShadow: `0 0 0 4px ${color("canvas-elevated")}`,
			}}
		>
			<Avatar
				size={FACE}
				shade={person.shade}
			/>
		</div>
	);
}

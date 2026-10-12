import { useVideoConfig } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import type { Person } from "@/projects/explainer/components/week/data";
import type { Place } from "@/projects/explainer/components/week/layout";
import { currentLanguage, prose } from "@/projects/explainer/language";
import { color, space } from "@/shared/theme";

/** The heading's face, its row height, and the space between the row and the card under it. */
export const HEADING = { face: 48, height: 56, gap: 16 };

/** From a heading's top to its card's top: 56 + 16 = 72. */
export const HEADED = HEADING.height + HEADING.gap;

type HeadingProps = { person: Person; place: Place; width: number; opacity?: number };

/**
 * Whose week it is: their face and name above the card, flush with its start (right) edge, as
 * Arabic reads. Drawn in the frame at one size, so all four names match whatever the card's
 * scale. `width` is the card's shown width at full size.
 * Example: a 1568 px card at x 191 and scale 0.47 ends at 191 + 737 = 928, so on a 1920 px
 * wide frame the heading's right edge is 1920 - 928 = 992 from the frame's right.
 * In English it sits flush with the card's left edge instead, at the card's own x.
 */
export function Heading({ person, place, width, opacity = 1 }: HeadingProps) {
	const frame = useVideoConfig();

	return (
		<div
			style={{
				position: "absolute",
				...flush({ place, width, frame: frame.width }),
				top: place.y - HEADED,
				height: HEADING.height,
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
				opacity,
			}}
		>
			<Avatar
				size={HEADING.face}
				shade={person.shade}
			/>
			<div style={{ ...prose("heading-md"), color: color("ink"), whiteSpace: "nowrap" }}>
				{person.name}
			</div>
		</div>
	);
}

type Flush = { place: Place; width: number; frame: number };

/**
 * The CSS side that holds a row flush with a card's start edge: its right edge in Arabic,
 * its left edge in English. `width` is the card's shown width at full size.
 */
export function flush({ place, width, frame }: Flush): { left: number } | { right: number } {
	if (currentLanguage() === "en") return { left: place.x };
	return { right: frame - (place.x + width * place.scale) };
}

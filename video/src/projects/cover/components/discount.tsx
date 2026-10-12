import { copy } from "@/projects/cover/components/copy";
import { DISCOUNT, type Format, top } from "@/projects/cover/components/layout";
import { color, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

/**
 * The waitlist discount as a corner mark in the top left: the amount large, in the cover's one
 * colour, and what it is for under it, small and grey. Both lines end on the same left edge.
 */
export function Discount({ format }: { format: Format }) {
	return (
		<div
			style={{
				position: "absolute",
				left: DISCOUNT.left,
				top: top(format),
				display: "flex",
				flexDirection: "column",
				alignItems: "flex-start",
			}}
		>
			<div style={{ ...text("display-xl"), direction: "ltr", color: color("link") }}>
				{copy.discount.amount}
			</div>
			<div style={{ ...arabic("body-md"), color: color("mute") }}>{copy.discount.label}</div>
		</div>
	);
}

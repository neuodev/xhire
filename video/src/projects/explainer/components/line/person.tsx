import { Avatar, type Ring } from "@/projects/explainer/components/avatar";
import type { Place, Shade } from "@/projects/explainer/components/line/layout";

type PersonProps = {
	spot: Place;
	/** The avatar's centre line on screen. */
	y: number;
	shade: Shade;
	/** How far they have come in, 0 to 1: they rise 16 px into place as they show. */
	shown: number;
	ring?: Ring;
	ringProgress?: number;
};

/** One applicant of the line, drawn centred on `spot.x`, `y`. */
export function Person({ spot, y, shade, shown, ring, ringProgress }: PersonProps) {
	return (
		<div
			style={{
				position: "absolute",
				left: spot.x - spot.size / 2,
				top: y - spot.size / 2,
				width: spot.size,
				height: spot.size,
				display: "flex",
				opacity: shown,
				translate: `0 ${(1 - shown) * 16}px`,
			}}
		>
			<Avatar
				size={spot.size}
				shade={shade}
				ring={ring}
				ringProgress={ringProgress}
			/>
		</div>
	);
}

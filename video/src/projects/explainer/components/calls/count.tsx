import { useCurrentFrame } from "remotion";
import { beats, calls } from "@/projects/explainer/components/calls/beats";
import { LAYOUT } from "@/projects/explainer/components/calls/layout";
import { LINE } from "@/projects/explainer/components/line/layout";
import { progress } from "@/projects/explainer/components/motion";
import { useFormat } from "@/projects/explainer/format";
import { color, space, text } from "@/shared/theme";
import { numeral } from "@/shared/type";

/**
 * How many of the 300 have been called, over the card (on its right edge in landscape, centred
 * and larger in portrait): "0 / 300" until the first call, one more as each person leaves the
 * line. It shows with the card.
 */
export function Count() {
	const frame = useCurrentFrame();
	const { card, count } = LAYOUT[useFormat()];
	const shown = progress({ frame, at: beats.card, frames: 12 });
	const called = calls.filter((call) => frame >= call.start).length;

	return (
		<div
			style={{
				position: "absolute",
				left: card.x,
				width: card.width,
				top: card.y - space("md"),
				display: "flex",
				flexDirection: "column",
				alignItems: count.align,
				direction: "ltr",
				opacity: shown,
				// Its bottom sits on `top`.
				translate: `0 calc(-100% + ${(1 - shown) * 16}px)`,
			}}
		>
			<div
				style={{
					...text(count.type),
					fontVariantNumeric: "tabular-nums",
					color: color("ink"),
				}}
			>
				{`${numeral(called)} / ${numeral(LINE.total)}`}
			</div>
			<div style={{ ...text("mono-eyebrow"), color: color("mute") }}>called</div>
		</div>
	);
}

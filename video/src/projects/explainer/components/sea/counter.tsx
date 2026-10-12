import { useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/sea/beats";
import { APPLICANTS } from "@/projects/explainer/components/sea/layout";
import { type Format, SAFE_CENTRE, useFormat } from "@/projects/explainer/format";
import { pick, prose } from "@/projects/explainer/language";
import { color, space } from "@/shared/theme";
import { numeral } from "@/shared/type";

/**
 * The card's centre: in landscape the middle of the frame above the caption strip, in portrait
 * the middle of the safe zone.
 */
const CENTRE: Record<Format, { x: number; y: number }> = {
	landscape: { x: 960, y: 450 },
	portrait: SAFE_CENTRE,
};

/** How far the card rises as it lifts in, in px. */
const LIFT = 24;

/**
 * "0 من 300 تمت مراجعتهم", lifted over the heap on "وكله": all of them still to review. The
 * same count the screening scene later takes to "300 من 300".
 */
export function Counter() {
	const frame = useCurrentFrame();
	const centre = CENTRE[useFormat()];
	const shown = progress({ frame, at: beats.count, frames: 12 });
	if (shown <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				left: centre.x,
				top: centre.y,
				translate: `-50% calc(-50% + ${LIFT * (1 - shown)}px)`,
				opacity: shown,
			}}
		>
			<Card
				lifted
				style={{
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					gap: space("xxs"),
					paddingInline: space("3xl"),
				}}
			>
				<Count />
				<div style={{ ...prose("body-lg"), color: color("mute") }}>
					{pick({ ar: "تمت مراجعتهم", en: "reviewed" })}
				</div>
			</Card>
		</div>
	);
}

/** "0 من 300", "0 of 300": none reviewed in ink, the total in grey. */
function Count() {
	return (
		<div
			style={{
				...prose("display-xl"),
				display: "flex",
				gap: space("sm"),
			}}
		>
			<span style={{ color: color("ink") }}>{numeral(0)}</span>
			<span style={{ color: color("mute") }}>{pick({ ar: "من", en: "of" })}</span>
			<span style={{ color: color("mute") }}>{numeral(APPLICANTS)}</span>
		</div>
	);
}

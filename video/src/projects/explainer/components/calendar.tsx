import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/calendar/beats";
import { Blocks } from "@/projects/explainer/components/calendar/blocks";
import { Slot } from "@/projects/explainer/components/calendar/slot";
import { Span } from "@/projects/explainer/components/calendar/span";
import { Weeks } from "@/projects/explainer/components/calendar/weeks";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";

// "سبع أسابيع، بقى ميعاد واحد": seven weeks of interviews collapse into one slot.
export function Calendar() {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [beats.fade, beats.end], [1, 0], clamp);

	return (
		<Stage>
			<AbsoluteFill style={{ opacity }}>
				<Weeks />
				<Span />
				<Slot />
				<Blocks />
			</AbsoluteFill>
		</Stage>
	);
}

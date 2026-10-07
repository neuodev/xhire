import { useCurrentFrame, useVideoConfig } from "remotion";
import { CARD, DECK, LANE } from "@/projects/explainer/components/assessment/layout";
import { span } from "@/projects/explainer/components/assessment/path";
import { emptied, submissions, titled } from "@/projects/explainer/components/assessment/timing";
import { ease } from "@/projects/explainer/components/motion";
import { color, space, text } from "@/shared/theme";

// label-sm's line height at video scale.
const HEIGHT = 40;
// The top of the queue's last card, before any card has left.
const deckTop = LANE - CARD.height / 2 - DECK.step * (submissions.length - 1);

// "technical task" above the queue, aligned with its front card's right edge. It shows as
// Ahmed names the task and leaves once the queue is empty.
export function TaskLabel() {
	const frame = useCurrentFrame();
	const { width } = useVideoConfig();
	const enter = span({ frame, from: titled, to: titled + 6, easing: ease });
	const leave = span({ frame, from: emptied, to: emptied + 6, easing: ease });
	if (enter <= 0) return null;

	return (
		<div
			style={{
				...text("label-sm"),
				position: "absolute",
				right: width - (DECK.x + CARD.width / 2),
				top: deckTop - space("sm") - HEIGHT,
				height: HEIGHT,
				direction: "ltr",
				color: color("body"),
				opacity: enter * (1 - leave),
				translate: `0 ${(1 - enter) * 8}px`,
			}}
		>
			technical task
		</div>
	);
}

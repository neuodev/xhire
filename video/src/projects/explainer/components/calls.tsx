import { beats } from "@/projects/explainer/components/calls/beats";
import { CallCard } from "@/projects/explainer/components/calls/card";
import { Count } from "@/projects/explainer/components/calls/count";
import { Line } from "@/projects/explainer/components/calls/line";
import { Callers } from "@/projects/explainer/components/calls/seat";
import { Fade } from "@/projects/explainer/components/line/fade";
import { Stage } from "@/projects/explainer/components/stage";

// "وبعدها screening calls، واحد واحد": the line of 300 waits for one screening call card. One by
// one, the person at the front sits in it for 15 minutes and leaves, and the line moves up a
// place, while the count of those called creeps from 0 toward 300.
export function Calls() {
	return (
		<Stage>
			<Fade end={beats.end}>
				<CallCard />
				<Count />
				<Line />
				<Callers />
			</Fade>
		</Stage>
	);
}

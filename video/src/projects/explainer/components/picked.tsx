import { Fade } from "@/projects/explainer/components/line/fade";
import { beats } from "@/projects/explainer/components/picked/beats";
import { Line } from "@/projects/explainer/components/picked/line";
import { Tags } from "@/projects/explainer/components/picked/tag";
import { Stage } from "@/projects/explainer/components/stage";

// "وفي الآخر؟ اخترنا أوّل حد ينفع، على القد. وأحسن واحد؟ يمكن محدش كلّمه أصلًا": the same line
// of 300. Thin rings sweep over the few at the front the team met; the last of them, the first
// who would do, steps up, barely okay. Then the camera glides far back along the line to the
// best one, near its end, whom nobody ever called.
export function Picked() {
	return (
		<Stage>
			<Fade end={beats.end}>
				<Line />
				<Tags />
			</Fade>
		</Stage>
	);
}

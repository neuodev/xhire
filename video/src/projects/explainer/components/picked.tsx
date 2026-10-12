import { Fade } from "@/projects/explainer/components/line/fade";
import { beats } from "@/projects/explainer/components/picked/beats";
import { Line } from "@/projects/explainer/components/picked/line";
import { Marks } from "@/projects/explainer/components/picked/marks";
import { Tags } from "@/projects/explainer/components/picked/tag";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";

/**
 * "وفي الآخر؟ اخترنا أوّل حد ينفع، على القد. وأحسن واحد؟ يمكن محدش كلّمه أصلًا": the same line
 * of 300. Thin rings sweep over the few at the front the team met; the last of them, the first
 * who would do, steps up, barely okay. Then the camera glides far back along the line to the
 * best one, near its end, whom nobody ever called: in portrait it pulls back to the whole line
 * first, the two of them marked (marks.tsx), then goes in.
 */
export function Picked({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade end={beats.end}>
				<Line />
				<Marks />
				<Tags />
			</Fade>
		</Stage>
	);
}

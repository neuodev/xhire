import { End } from "@/projects/explainer/components/pipeline/end";
import { Ranking } from "@/projects/explainer/components/pipeline/ranking";
import { River } from "@/projects/explainer/components/pipeline/river";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";

/**
 * "عشان توظّف أحسن حد اتقدم": the pipeline narrows 300 applicants to the best five and lifts the
 * first. Then the end card: the logo, the waitlist button and the address.
 */
export function Pipeline({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<River />
			<Ranking />
			<End />
		</Stage>
	);
}

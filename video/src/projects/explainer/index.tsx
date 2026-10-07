import { AbsoluteFill, Html5Audio, Series, staticFile } from "remotion";
import { Assessment } from "@/projects/explainer/components/assessment";
import { Calendar } from "@/projects/explainer/components/calendar";
import { Captions } from "@/projects/explainer/components/captions";
import { Cheaters } from "@/projects/explainer/components/cheaters";
import { Flood } from "@/projects/explainer/components/flood";
import { Interviews } from "@/projects/explainer/components/interviews";
import { Pipeline } from "@/projects/explainer/components/pipeline";
import { Queue } from "@/projects/explainer/components/queue";
import { Screening } from "@/projects/explainer/components/screening";

// The film: Ahmed's hire that went wrong, then Xhire doing the same work for every applicant
// at once. Scene lengths match timeline.ts. The voice and the captions run over all of it as
// shared tracks.
export function Explainer() {
	return (
		<AbsoluteFill>
			<Scenes />
			<Captions />
			<Html5Audio src={staticFile("explainer/voice.wav")} />
		</AbsoluteFill>
	);
}

function Scenes() {
	return (
		<Series>
			<Series.Sequence
				durationInFrames={327}
				name="Flood"
			>
				<Flood />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={613}
				name="Queue"
			>
				<Queue />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={185}
				name="Cheaters"
			>
				<Cheaters />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={224}
				name="Screening"
			>
				<Screening />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={147}
				name="Assessment"
			>
				<Assessment />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={241}
				name="Interviews"
			>
				<Interviews />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={131}
				name="Calendar"
			>
				<Calendar />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={250}
				name="Pipeline"
			>
				<Pipeline />
			</Series.Sequence>
		</Series>
	);
}

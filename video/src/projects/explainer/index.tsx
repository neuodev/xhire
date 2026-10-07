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
				durationInFrames={310}
				name="Flood"
			>
				<Flood />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={425}
				name="Queue"
			>
				<Queue />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={220}
				name="Cheaters"
			>
				<Cheaters />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={217}
				name="Screening"
			>
				<Screening />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={124}
				name="Assessment"
			>
				<Assessment />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={225}
				name="Interviews"
			>
				<Interviews />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={105}
				name="Calendar"
			>
				<Calendar />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={252}
				name="Pipeline"
			>
				<Pipeline />
			</Series.Sequence>
		</Series>
	);
}

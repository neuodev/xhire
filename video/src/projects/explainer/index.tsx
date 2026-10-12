import { AbsoluteFill, Html5Audio, Series, staticFile } from "remotion";
import { Assessment } from "@/projects/explainer/components/assessment";
import { Call } from "@/projects/explainer/components/call";
import { Calls } from "@/projects/explainer/components/calls";
import { Captions } from "@/projects/explainer/components/captions";
import { Cheaters } from "@/projects/explainer/components/cheaters";
import { Flood } from "@/projects/explainer/components/flood";
import { Interviews } from "@/projects/explainer/components/interviews";
import { Picked } from "@/projects/explainer/components/picked";
import { Pipeline } from "@/projects/explainer/components/pipeline";
import { Saved } from "@/projects/explainer/components/saved";
import { Screening } from "@/projects/explainer/components/screening";
import { Sea } from "@/projects/explainer/components/sea";
import { Team } from "@/projects/explainer/components/team";
import type { VersionProps } from "@/projects/explainer/format";
import { Localized, pick } from "@/projects/explainer/language";
import { scenes } from "@/projects/explainer/timeline";
import { Themed } from "@/shared/theme";

/**
 * The film: Ahmed's hire that went wrong, then Xhire doing the same work for every applicant
 * at once, wide or tall (format.ts), in Arabic or English (language.ts). Each language has
 * its own scene lengths (timeline.ts), so the sequences read them from there rather than as
 * literals. The voice and the captions run over all of it as shared tracks.
 */
export function Explainer(version: VersionProps) {
	return (
		<Themed theme={version.theme}>
			<Localized language={version.language}>
				<Film {...version} />
			</Localized>
		</Themed>
	);
}

function Film(version: VersionProps) {
	return (
		<AbsoluteFill>
			<Scenes {...version} />
			<Captions format={version.format} />
			<Html5Audio src={staticFile(voice())} />
		</AbsoluteFill>
	);
}

/** Each language's voice-over, in public/. */
function voice(): string {
	return pick<string>({ ar: "explainer/voice.wav", en: "explainer/en/voice.wav" });
}

function Scenes(version: VersionProps) {
	return (
		<Series>
			<Series.Sequence
				durationInFrames={scenes.flood.duration}
				name="Flood"
			>
				<Flood {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.sea.duration}
				name="Sea"
			>
				<Sea {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.calls.duration}
				name="Calls"
			>
				<Calls {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.cheaters.duration}
				name="Cheaters"
			>
				<Cheaters {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.team.duration}
				name="Team"
			>
				<Team {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.picked.duration}
				name="Picked"
			>
				<Picked {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.screening.duration}
				name="Screening"
			>
				<Screening {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.call.duration}
				name="Call"
			>
				<Call {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.assessment.duration}
				name="Assessment"
			>
				<Assessment {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.interviews.duration}
				name="Interviews"
			>
				<Interviews {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.saved.duration}
				name="Saved"
			>
				<Saved {...version} />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={scenes.pipeline.duration}
				name="Pipeline"
			>
				<Pipeline {...version} />
			</Series.Sequence>
		</Series>
	);
}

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
import { Themed } from "@/shared/theme";

// The film: Ahmed's hire that went wrong, then Xhire doing the same work for every applicant
// at once, wide or tall (format.ts). Scene lengths match timeline.ts. The voice and the
// captions run over all of it as shared tracks.
export function Explainer({ format, theme }: VersionProps) {
	return (
		<Themed theme={theme}>
			<Film
				format={format}
				theme={theme}
			/>
		</Themed>
	);
}

function Film({ format, theme }: VersionProps) {
	return (
		<AbsoluteFill>
			<Scenes
				format={format}
				theme={theme}
			/>
			<Captions format={format} />
			<Html5Audio src={staticFile("explainer/voice.wav")} />
		</AbsoluteFill>
	);
}

function Scenes({ format, theme }: VersionProps) {
	return (
		<Series>
			<Series.Sequence
				durationInFrames={201}
				name="Flood"
			>
				<Flood
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={150}
				name="Sea"
			>
				<Sea
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={101}
				name="Calls"
			>
				<Calls
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={220}
				name="Cheaters"
			>
				<Cheaters
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={122}
				name="Team"
			>
				<Team
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={226}
				name="Picked"
			>
				<Picked
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={224}
				name="Screening"
			>
				<Screening
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={94}
				name="Call"
			>
				<Call
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={150}
				name="Assessment"
			>
				<Assessment
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={198}
				name="Interviews"
			>
				<Interviews
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={113}
				name="Saved"
			>
				<Saved
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={293}
				name="Pipeline"
			>
				<Pipeline
					format={format}
					theme={theme}
				/>
			</Series.Sequence>
		</Series>
	);
}

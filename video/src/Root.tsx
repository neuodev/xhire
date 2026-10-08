import { Composition, Folder, Still } from "remotion";
import { Cover } from "@/projects/cover";
import { CoverPropsSchema, LAYOUTS, WIDTH } from "@/projects/cover/components/layout";
import { Explainer } from "@/projects/explainer";
import { Assessment } from "@/projects/explainer/components/assessment";
import { Calendar } from "@/projects/explainer/components/calendar";
import { Cheaters } from "@/projects/explainer/components/cheaters";
import { Flood } from "@/projects/explainer/components/flood";
import { Interviews } from "@/projects/explainer/components/interviews";
import { Pipeline } from "@/projects/explainer/components/pipeline";
import { Queue } from "@/projects/explainer/components/queue";
import { Screening } from "@/projects/explainer/components/screening";
import { duration, scenes } from "@/projects/explainer/timeline";

const frame = { fps: 30, width: 1920, height: 1080 };

// Registers every composition, one <Folder> per project: the film first, then each of its
// scenes on its own. Studio finds this file by its name, hence the capital R.
export function Root() {
	return (
		<>
			<Explainers />
			<Folder name="cover">
				<Still
					id="cover-profile"
					component={Cover}
					schema={CoverPropsSchema}
					defaultProps={{ format: "profile" }}
					width={WIDTH}
					height={LAYOUTS.profile.height}
				/>
				<Still
					id="cover-company"
					component={Cover}
					schema={CoverPropsSchema}
					defaultProps={{ format: "company" }}
					width={WIDTH}
					height={LAYOUTS.company.height}
				/>
			</Folder>
		</>
	);
}

function Explainers() {
	return (
		<Folder name="explainer">
			<Composition
				id="explainer"
				component={Explainer}
				durationInFrames={duration}
				{...frame}
			/>
			<Composition
				id="explainer-flood"
				component={Flood}
				durationInFrames={scenes.flood.duration}
				{...frame}
			/>
			<Composition
				id="explainer-queue"
				component={Queue}
				durationInFrames={scenes.queue.duration}
				{...frame}
			/>
			<Composition
				id="explainer-cheaters"
				component={Cheaters}
				durationInFrames={scenes.cheaters.duration}
				{...frame}
			/>
			<Composition
				id="explainer-screening"
				component={Screening}
				durationInFrames={scenes.screening.duration}
				{...frame}
			/>
			<Composition
				id="explainer-assessment"
				component={Assessment}
				durationInFrames={scenes.assessment.duration}
				{...frame}
			/>
			<Composition
				id="explainer-interviews"
				component={Interviews}
				durationInFrames={scenes.interviews.duration}
				{...frame}
			/>
			<Composition
				id="explainer-calendar"
				component={Calendar}
				durationInFrames={scenes.calendar.duration}
				{...frame}
			/>
			<Composition
				id="explainer-pipeline"
				component={Pipeline}
				durationInFrames={scenes.pipeline.duration}
				{...frame}
			/>
		</Folder>
	);
}

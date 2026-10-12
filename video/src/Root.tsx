import type { ComponentType } from "react";
import { Composition, Folder, Still } from "remotion";
import { Cover } from "@/projects/cover";
import { CoverPropsSchema, LAYOUTS, WIDTH } from "@/projects/cover/components/layout";
import { Explainer } from "@/projects/explainer";
import { Assessment } from "@/projects/explainer/components/assessment";
import { Call } from "@/projects/explainer/components/call";
import { Calls } from "@/projects/explainer/components/calls";
import { Cheaters } from "@/projects/explainer/components/cheaters";
import { Flood } from "@/projects/explainer/components/flood";
import { Interviews } from "@/projects/explainer/components/interviews";
import { Picked } from "@/projects/explainer/components/picked";
import { Pipeline } from "@/projects/explainer/components/pipeline";
import { Saved } from "@/projects/explainer/components/saved";
import { Screening } from "@/projects/explainer/components/screening";
import { Sea } from "@/projects/explainer/components/sea";
import { Team } from "@/projects/explainer/components/team";
import { FRAMES, type VersionProps, VersionPropsSchema } from "@/projects/explainer/format";
import { DURATION, FPS, type Scene, scenesFor } from "@/projects/explainer/timeline";
import { versions } from "@/projects/explainer/versions";

/**
 * Registers every composition, one <Folder> per project: the film first, then each of its
 * scenes on its own. Studio finds this file by its name, hence the capital R.
 */
export function Root() {
	return (
		<>
			{versions.map((version) => (
				<Explainers
					key={version.id}
					{...version}
				/>
			))}
			<Folder name="cover">
				<Still
					id="cover-profile"
					component={Cover}
					schema={CoverPropsSchema}
					defaultProps={{ format: "profile", theme: "light" }}
					width={WIDTH}
					height={LAYOUTS.profile.height}
				/>
				<Still
					id="cover-company"
					component={Cover}
					schema={CoverPropsSchema}
					defaultProps={{ format: "company", theme: "light" }}
					width={WIDTH}
					height={LAYOUTS.company.height}
				/>
			</Folder>
		</>
	);
}

/** Every scene of the film in order, with its component. */
const parts: { scene: Scene; component: ComponentType<VersionProps> }[] = [
	{ scene: "flood", component: Flood },
	{ scene: "sea", component: Sea },
	{ scene: "calls", component: Calls },
	{ scene: "cheaters", component: Cheaters },
	{ scene: "team", component: Team },
	{ scene: "picked", component: Picked },
	{ scene: "screening", component: Screening },
	{ scene: "call", component: Call },
	{ scene: "assessment", component: Assessment },
	{ scene: "interviews", component: Interviews },
	{ scene: "saved", component: Saved },
	{ scene: "pipeline", component: Pipeline },
];

/**
 * One version of the explainer (versions.ts): its film, then each scene on its own, all named
 * after the version's id (explainer-portrait, explainer-portrait-flood…).
 */
function Explainers({ id, format, theme, language }: { id: string } & VersionProps) {
	const frame = { fps: FPS, ...FRAMES[format] };
	const scenes = scenesFor(language);
	return (
		<Folder name={id}>
			<Composition
				id={id}
				component={Explainer}
				schema={VersionPropsSchema}
				defaultProps={{ format, theme, language }}
				durationInFrames={DURATION[language]}
				{...frame}
			/>
			{parts.map((part) => (
				<Composition
					key={part.scene}
					id={`${id}-${part.scene}`}
					component={part.component}
					schema={VersionPropsSchema}
					defaultProps={{ format, theme, language }}
					durationInFrames={scenes[part.scene].duration}
					{...frame}
				/>
			))}
		</Folder>
	);
}

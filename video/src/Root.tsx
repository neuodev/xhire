import type { ComponentType } from "react";
import { Composition, Folder } from "remotion";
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
import { Landing } from "@/projects/landing";
import { Invite } from "@/projects/landing/components/invite";
import { Scroll } from "@/projects/landing/components/scroll";
import { Slots } from "@/projects/landing/components/slots";
import {
	CUTS,
	DURATION as LANDING_DURATION,
	FPS as LANDING_FPS,
	HEIGHT as LANDING_HEIGHT,
	WIDTH as LANDING_WIDTH,
} from "@/projects/landing/timeline";
import { Recording } from "@/projects/screencast/components/recording";
import { PROPS_BY_LANG, ScreencastPropsSchema } from "@/projects/screencast/props";
import {
	recordingMetadata,
	FPS as SCREENCAST_FPS,
	HEIGHT as SCREENCAST_HEIGHT,
	WIDTH as SCREENCAST_WIDTH,
} from "@/projects/screencast/timeline";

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
			<Landings />
			<Screencasts />
		</>
	);
}

/** The screencast's languages, Arabic first as the default locale. */
const screencastLangs = ["ar", "en"] as const;

/**
 * The screencast (projects/screencast): an OBS take laid out in the brand, 1920x1080 at
 * 30 fps, one folder per language (screencast-ar, screencast-en), each with its recording
 * scene (screencast-ar-recording…). The scene lasts as long as the take's screen file, which
 * recordingMetadata reads; the duration given here is only Studio's placeholder until it has.
 */
function Screencasts() {
	return (
		<Folder name="screencast">
			{screencastLangs.map((lang) => (
				<Screencast
					key={lang}
					lang={lang}
				/>
			))}
		</Folder>
	);
}

/** One language's screencast compositions, with that language's defaults. */
function Screencast({ lang }: { lang: (typeof screencastLangs)[number] }) {
	return (
		<Folder name={`screencast-${lang}`}>
			<Composition
				id={`screencast-${lang}-recording`}
				component={Recording}
				schema={ScreencastPropsSchema}
				defaultProps={PROPS_BY_LANG[lang]}
				calculateMetadata={recordingMetadata}
				durationInFrames={SCREENCAST_FPS}
				fps={SCREENCAST_FPS}
				width={SCREENCAST_WIDTH}
				height={SCREENCAST_HEIGHT}
			/>
		</Folder>
	);
}

/** The landing page's scenes in order, with their components. */
const landingParts = [
	{ id: "scroll", component: Scroll, duration: CUTS.scroll.duration },
	{ id: "slots", component: Slots, duration: CUTS.slots.duration },
	{ id: "invite", component: Invite, duration: CUTS.invite.duration },
];

/**
 * The landing page scroll for LinkedIn (projects/landing): its film, then each scene on its
 * own (landing-scroll, landing-slots, landing-invite), all 1080x1350 at 60 fps.
 */
function Landings() {
	const frame = { fps: LANDING_FPS, width: LANDING_WIDTH, height: LANDING_HEIGHT };
	return (
		<Folder name="landing">
			<Composition
				id="landing"
				component={Landing}
				durationInFrames={LANDING_DURATION}
				{...frame}
			/>
			{landingParts.map((part) => (
				<Composition
					key={part.id}
					id={`landing-${part.id}`}
					component={part.component}
					durationInFrames={part.duration}
					{...frame}
				/>
			))}
		</Folder>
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

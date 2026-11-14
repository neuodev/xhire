import { AbsoluteFill, Html5Audio, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Column } from "@/projects/screencast/components/column";
import { Screen } from "@/projects/screencast/components/screen";
import { Spotlight } from "@/projects/screencast/components/spotlight";
import { focusOf, type Levels, levelsAt } from "@/projects/screencast/focus";
import { FOCUS_MARGIN, MARGIN } from "@/projects/screencast/layout";
import type { ScreencastProps } from "@/projects/screencast/props";
import { takeFile } from "@/projects/screencast/timeline";
import { color, Themed } from "@/shared/theme";

/**
 * The recording scene: the take laid out on the brand's dark canvas, the screen and the
 * column beside it, with the voice; at its focus moments the screen or the camera takes the
 * stage alone. It runs as long as the screen file (recordingMetadata), from the take's first
 * frame.
 */
export function Recording(props: ScreencastProps) {
	return (
		<Themed theme="dark">
			<Layout {...props} />
		</Themed>
	);
}

/**
 * The stage and the column in a row, one margin around and between them; the column
 * stretches to the stage's height. Both languages share this layout, the column on the
 * right; only the column's lockup and text change with the language. The margins tighten as
 * either part comes into focus, so the stage grows while keeping clear of the frame's edges;
 * the screen and the camera share that box, so both focuses look alike.
 *   focus 0 → margins 32;  0.5 → 24;  1 → 16
 */
function Layout(props: ScreencastProps) {
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	const levels = levelsAt({ frame, fps, moments: props.moments });
	const margin = interpolate(focusOf(levels), [0, 1], [MARGIN, FOCUS_MARGIN]);
	return (
		<AbsoluteFill style={{ background: color("canvas-dark"), padding: margin }}>
			<div style={{ display: "flex", gap: margin }}>
				<Stage
					screen={props.screen.file}
					camera={props.camera.file}
					levels={levels}
					margin={margin}
				/>
				<Column
					lang={props.lang}
					title={props.title}
					camera={props.camera.file}
					name={props.presenter.name}
					focus={focusOf(levels)}
				/>
			</div>
			<Voice
				file={props.voice.file}
				offset={props.voice.offset}
			/>
		</AbsoluteFill>
	);
}

/** The take's screen and camera files, the focus levels, and the frame's margins now. */
type StageProps = { screen: string; camera: string; levels: Levels; margin: number };

/**
 * The stage: the screen recording, sized by its file and the margins, and the camera
 * spotlight over the same box, shown as the camera comes into focus.
 */
function Stage({ screen, camera, levels, margin }: StageProps) {
	return (
		<div style={{ position: "relative", flexShrink: 0 }}>
			<Screen
				file={screen}
				levels={levels}
				margin={margin}
			/>
			<Spotlight
				file={camera}
				level={levels.camera}
			/>
		</div>
	);
}

/**
 * The voice: the audio of OBS's main recording, skipping the frames it started before the
 * screen and camera files so the lips and the words line up.
 *   offset 2 → the film's frame 0 plays the main recording's frame 2
 */
function Voice({ file, offset }: { file: string; offset: number }) {
	return (
		<Html5Audio
			src={takeFile(file)}
			trimBefore={offset}
		/>
	);
}

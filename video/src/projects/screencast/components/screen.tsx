import { OffthreadVideo } from "remotion";
import type { Levels } from "@/projects/screencast/focus";
import { areaOf, RECEDE } from "@/projects/screencast/layout";
import { takeFile } from "@/projects/screencast/timeline";
import { radius, ring } from "@/shared/theme";

/** The screen file, the focus levels, and the margins the frame has at this moment. */
type ScreenProps = { file: string; levels: Levels; margin: number };

/**
 * The whole screen recording, nothing cut or covering it, with rounded corners and the ring
 * around them. It grows as the margins tighten with the screen in focus; with the camera in
 * focus it steps back, fading and shrinking slightly.
 *   margin 32 → 1572x1016;  margin 16 → 1621x1048
 *   camera 1 → opacity 0, scale 0.96
 */
export function Screen({ file, levels, margin }: ScreenProps) {
	return (
		<div
			style={{
				flexShrink: 0,
				overflow: "hidden",
				borderRadius: radius("md"),
				boxShadow: ring(),
				opacity: 1 - levels.camera,
				transform: `scale(${1 - RECEDE * levels.camera})`,
			}}
		>
			<Recording
				file={file}
				margin={margin}
			/>
		</div>
	);
}

/**
 * The screen file. It sets no width or height, only the room the margins leave as maxima, so
 * the browser scales the file's own pixels down to fit and keeps its shape.
 *   margin 32 → at most 1584x1016 → 1572x1016
 *   margin 16 → at most 1632x1048 → 1621x1048
 * Muted: the file's audio track is silent.
 */
function Recording({ file, margin }: { file: string; margin: number }) {
	const area = areaOf(margin);
	return (
		<OffthreadVideo
			src={takeFile(file)}
			muted
			style={{ display: "block", maxWidth: area.width, maxHeight: area.height }}
		/>
	);
}

import { OffthreadVideo } from "remotion";
import { RECEDE } from "@/projects/screencast/layout";
import { takeFile } from "@/projects/screencast/timeline";
import { radius, ring } from "@/shared/theme";

/** The camera recording's file in public/screencast/, and how far the camera is in focus. */
type SpotlightProps = { file: string; level: number };

/**
 * The camera on the stage, filling exactly the screen's box, so its top and bottom line up
 * with the column's lockup and bottom as the screen's do, with the screen's corners and ring.
 * The 16:9 camera is scaled to the box's height and its sides trimmed (the room, never the
 * presenter). It rises as Linear's modal does, fading in from 96% of its size, and leaves the
 * same way.
 *   box 1572x1016 → camera 1806x1016, 117 px trimmed from each side
 *   level 0.5 → opacity 0.5, scale 0.98
 * Muted: the file's audio track is silent.
 */
export function Spotlight({ file, level }: SpotlightProps) {
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				overflow: "hidden",
				borderRadius: radius("md"),
				boxShadow: ring(),
				opacity: level,
				transform: `scale(${1 - RECEDE * (1 - level)})`,
			}}
		>
			<OffthreadVideo
				src={takeFile(file)}
				muted
				style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
			/>
		</div>
	);
}

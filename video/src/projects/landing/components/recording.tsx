import { AbsoluteFill, OffthreadVideo, staticFile } from "remotion";
import { HEIGHT, RECORDING } from "@/projects/landing/timeline";

type RecordingProps = { trimBefore: number; playbackRate: number };

/**
 * The page's background as the recording shows it, sampled from its top and bottom rows in
 * rendered frames: #f7f7f7 in nearly every one. Not a token: the canvas token (#fafafa) draws
 * a visible band against it, so the frame takes the recording's own colour instead.
 */
const PAGE = "#f7f7f7";

/**
 * The screen recording, from `trimBefore` at `playbackRate`, centred on the page's own
 * background so the 4:5 frame's spare height reads as more page.
 *   (1350 − 1284) / 2 = 33 px above and below
 * The video is muted: the recording has no sound; any the film gets is its own track.
 */
export function Recording({ trimBefore, playbackRate }: RecordingProps) {
	return (
		<AbsoluteFill style={{ background: PAGE }}>
			<OffthreadVideo
				src={staticFile("landing/screen.mp4")}
				trimBefore={trimBefore}
				playbackRate={playbackRate}
				muted
				style={{
					position: "absolute",
					top: (HEIGHT - RECORDING.height) / 2,
					width: RECORDING.width,
					height: RECORDING.height,
				}}
			/>
		</AbsoluteFill>
	);
}

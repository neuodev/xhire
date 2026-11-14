/**
 * The screencast's frame and length. The recording scene lasts as long as the take's screen
 * file, read from the file itself when Studio opens the composition, so a new take needs no
 * code change.
 */
import { ALL_FORMATS, Input, UrlSource } from "mediabunny";
import { type CalculateMetadataFunction, staticFile } from "remotion";
import type { ScreencastProps } from "@/projects/screencast/props";

/** Frames per second: 30, as OBS records. */
export const FPS = 30;

/** The frame: 1920x1080, VIDEO.md's default. */
export const WIDTH = 1920;
export const HEIGHT = 1080;

/**
 * A file of the take, by its name in public/screencast/, as a URL Remotion serves.
 *   "sample/camera.mp4" → "/static-…/screencast/sample/camera.mp4"
 */
export function takeFile(file: string): string {
	return staticFile(`screencast/${file}`);
}

/**
 * A media file's length in seconds, read from its container by Mediabunny.
 *   the sample's screen file → 13 s
 */
async function secondsOf(url: string): Promise<number> {
	const input = new Input({ formats: ALL_FORMATS, source: new UrlSource(url) });
	const seconds = await input.computeDuration();
	input.dispose();
	return seconds;
}

/**
 * The recording scene's length: the screen file's, in whole frames. Rounded rather than
 * floored, as a length that is a whole number of frames can read a hair under it.
 *   the sample, 13 s × 30 = 390 frames;  a 12.9333 s take × 30 = 387.99… → 388 frames
 */
export const recordingMetadata: CalculateMetadataFunction<ScreencastProps> = async ({ props }) => {
	const seconds = await secondsOf(takeFile(props.screen.file));
	return { durationInFrames: Math.round(seconds * FPS) };
};

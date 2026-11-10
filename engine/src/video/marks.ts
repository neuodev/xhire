/**
 * What is drawn on the final video, each an SVG file in engine/assets/video/ that is drawn as a PNG
 * for ffmpeg while the video is made (video/ffmpeg.ts), so none needs a build: the logo and the muted
 * mic in its top corner, and the slate while the camera is off, filled in with the candidate's photo
 * and name.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** The files' folder, engine/assets/video/, from src/video/ (tsx) and dist/video/ (node) alike. */
const ASSETS = new URL("../../assets/video/", import.meta.url);

/** The white logo, 88 × 26 px. */
export const LOGO = fileURLToPath(new URL("logo.svg", ASSETS));

/** The logo's width, in pixels, as logo.svg sets it: the muted mic is placed after it. */
export const LOGO_WIDTH = 88;

/** The muted mic, 22 × 26 px: a white disc with the mic cut through it. */
export const MUTED = fileURLToPath(new URL("muted.svg", ASSETS));

/** The slate, with the photo's href and the name to fill in. */
const SLATE = new URL("slate.svg", ASSETS);

/** The final video's width, in pixels, which slate.svg is drawn at. */
export const WIDTH = 1280;

/** The final video's height, in pixels, which slate.svg is drawn at. */
export const HEIGHT = 720;

/** The photo's href for no photo: an empty one, which draws nothing over the plain circle. */
const NO_PHOTO = "";

/** The name's text for no name: an empty one, which draws nothing. */
const NO_NAME = "";

/** The name as XML text: "A & B" → "A &amp; B". */
function escapeXml(name: string): string {
	return name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * The picture while the camera is off: slate.svg with the candidate's photo and name filled in, each
 * by a function, so a `$` in a name is kept as it is rather than read as a replacement pattern:
 *   { name: "Ahmed <Ghait>", photo: null } → href="" (a plain circle) over "Ahmed &lt;Ghait&gt;"
 */
export async function buildSlate({
	name,
	photo,
}: {
	/** The candidate's name; null for none. */
	name: string | null;
	/** Their photo, as a data URL; null for none. */
	photo: string | null;
}): Promise<string> {
	const slate = await readFile(SLATE, "utf8");
	return slate
		.replace("{photo}", () => photo ?? NO_PHOTO)
		.replace("{name}", () => (name === null ? NO_NAME : escapeXml(name)));
}

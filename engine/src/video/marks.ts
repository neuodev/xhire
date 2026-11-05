/** What is drawn on the final video, each an SVG that ffmpeg reads as an image, so none needs a build. */

/** The logo's path (brand/white/horizontal.svg), its viewBox 345.017 × 103.538. */
const LOGO_PATH =
	"M2.25 8.238A5.117 5.117 0 0 0 0.878 15.344L22.36 47.099A10.234 10.234 0 0 1 22.36 58.567L0.878 90.323A5.117 5.117 0 0 0 2.25 97.428L7.901 101.251A5.117 5.117 0 0 0 15.007 99.879L36.487 68.124A27.29 27.29 0 0 0 36.487 37.543L15.007 5.787A5.117 5.117 0 0 0 7.901 4.416ZM77.403 4.416A5.117 5.117 0 0 0 70.298 5.787L48.817 37.543A27.29 27.29 0 0 0 48.817 68.124L70.298 99.879A5.117 5.117 0 0 0 77.403 101.251L83.055 97.428A5.117 5.117 0 0 0 84.425 90.323L62.945 58.567A10.234 10.234 0 0 1 62.945 47.099L84.425 15.344A5.117 5.117 0 0 0 83.055 8.238ZM102.683 102.129Q101.221 102.129 100.27 101.178Q99.318 100.226 99.318 98.764V5.494Q99.318 4.032 100.27 3.081Q101.221 2.129 102.683 2.129H114.552Q116.014 2.129 116.965 3.081Q117.916 4.032 117.916 5.494V37.703Q121.666 33.093 127.168 30.287Q132.671 27.481 140.727 27.481Q149.4 27.481 155.808 31.343Q162.217 35.205 165.705 42.292Q169.193 49.378 169.193 59.19V98.764Q169.193 100.226 168.242 101.178Q167.29 102.129 165.828 102.129H153.906Q152.444 102.129 151.493 101.178Q150.541 100.226 150.541 98.764V60.001Q150.541 51.555 146.432 46.822Q142.324 42.091 134.475 42.091Q126.976 42.091 122.447 46.822Q117.916 51.555 117.916 60.001V98.764Q117.916 100.226 116.965 101.178Q116.014 102.129 114.552 102.129ZM189.852 102.129Q188.391 102.129 187.439 101.178Q186.488 100.226 186.488 98.764V32.254Q186.488 30.793 187.439 29.841Q188.391 28.889 189.852 28.889H200.869Q202.331 28.889 203.282 29.841Q204.234 30.793 204.234 32.254V98.764Q204.234 100.226 203.282 101.178Q202.331 102.129 200.869 102.129ZM189.155 16.587Q187.693 16.587 186.741 15.636Q185.79 14.684 185.79 13.222V3.453Q185.79 1.991 186.741 0.996Q187.693 0 189.155 0H201.479Q202.941 0 203.937 0.996Q204.931 1.991 204.931 3.453V13.222Q204.931 14.684 203.937 15.636Q202.941 16.587 201.479 16.587ZM225.597 102.129Q224.136 102.129 223.184 101.178Q222.232 100.226 222.232 98.764V32.342Q222.232 30.88 223.184 29.885Q224.136 28.889 225.597 28.889H236.314Q237.775 28.889 238.771 29.885Q239.766 30.88 239.766 32.342V38.236Q243.047 33.678 248.128 31.284Q253.21 28.889 259.986 28.889H265.782Q267.244 28.889 268.196 29.841Q269.147 30.793 269.147 32.254V41.784Q269.147 43.246 268.196 44.198Q267.244 45.149 265.782 45.149H255.149Q248.295 45.149 244.429 49.014Q240.564 52.88 240.564 59.733V98.764Q240.564 100.226 239.57 101.178Q238.574 102.129 237.113 102.129ZM310.538 103.538Q295.066 103.538 285.947 94.54Q276.827 85.544 276.126 69.067Q276.039 67.647 276.039 65.349Q276.039 63.052 276.126 61.685Q276.671 51.149 280.926 43.453Q285.181 35.756 292.723 31.619Q300.265 27.481 310.485 27.481Q321.833 27.481 329.48 32.193Q337.127 36.906 341.073 45.26Q345.017 53.616 345.017 64.565V67.475Q345.017 68.937 344.022 69.889Q343.027 70.84 341.565 70.84H294.512Q294.512 70.893 294.512 71.297Q294.512 71.701 294.512 71.983Q294.687 76.99 296.538 81.257Q298.389 85.524 301.935 88.131Q305.48 90.738 310.431 90.738Q314.518 90.738 317.255 89.493Q319.992 88.246 321.72 86.649Q323.449 85.052 324.153 84.085Q325.421 82.466 326.178 82.114Q326.936 81.762 328.539 81.762H340Q341.321 81.762 342.237 82.564Q343.152 83.365 343.011 84.685Q342.871 86.923 340.722 90.13Q338.573 93.337 334.495 96.42Q330.417 99.503 324.372 101.52Q318.328 103.538 310.538 103.538ZM294.512 59.28H326.633V58.877Q326.633 53.324 324.728 49.075Q322.824 44.825 319.19 42.42Q315.557 40.014 310.485 40.014Q305.411 40.014 301.822 42.42Q298.233 44.825 296.372 49.075Q294.512 53.324 294.512 58.877Z";

/** The logo's width, in pixels. */
export const LOGO_WIDTH = 88;

/** The height both marks share, in pixels, so their tops and bottoms line up. */
const MARK_HEIGHT = 26;

/** The white logo alone. */
export const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="${LOGO_WIDTH}" height="${MARK_HEIGHT}" viewBox="0 0 345.017 103.538"><path fill="#ffffff" d="${LOGO_PATH}"/></svg>`;

/**
 * The muted mic alone: lucide's MicOff in red, as the call's own tile shows it. Its viewBox is cut to
 * what it draws, so it fills the height as the logo does: 2 to 22, and 1 more for the stroke.
 */
export const MUTED_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="${MARK_HEIGHT}" height="${MARK_HEIGHT}" viewBox="1 1 22 22"><g fill="none" stroke="#e5484d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19v3"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M16.95 16.95A7 7 0 0 1 5 12v-2"/><path d="M18.89 13.23A7 7 0 0 0 19 12v-2"/><path d="m2 2 20 20"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/></g></svg>`;

/** The final video's width, in pixels. */
export const WIDTH = 1280;

/** The final video's height, in pixels. */
export const HEIGHT = 720;

/** The photo's diameter, in pixels. */
const PHOTO_SIZE = 240;

/** The gap between the photo and the name, in pixels. */
const GAP = 32;

/** The name's font size, in pixels. */
const NAME_SIZE = 36;

/** The photo and name's block, centred: (720 − (240 + 32 + 36)) ÷ 2 = 206 px from the top. */
const TOP = (HEIGHT - (PHOTO_SIZE + GAP + NAME_SIZE)) / 2;

/** The name as XML text: "A & B" → "A &amp; B". */
function escapeXml(name: string): string {
	return name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * The picture while the camera is off: the candidate's photo in a circle, a plain one with none, and
 * their name under it, if they have one, on the dark canvas:
 *   { name: "Ahmed <Ghait>", photo: null } → a grey circle over "Ahmed &lt;Ghait&gt;"
 */
export function buildSlate({
	name,
	photo,
}: {
	/** The candidate's name; null for none. */
	name: string | null;
	/** Their photo, as a data URL; null for none. */
	photo: string | null;
}): string {
	const radius = PHOTO_SIZE / 2;
	const centre = { x: WIDTH / 2, y: TOP + radius };
	const box = `x="${centre.x - radius}" y="${TOP}" width="${PHOTO_SIZE}" height="${PHOTO_SIZE}"`;
	const image =
		photo === null
			? ""
			: `<image href="${photo}" ${box} clip-path="url(#circle)" preserveAspectRatio="xMidYMid slice"/>`;
	const label =
		name === null
			? ""
			: `<text x="${centre.x}" y="${TOP + PHOTO_SIZE + GAP + NAME_SIZE}" text-anchor="middle" font-family="Rubik, sans-serif" font-size="${NAME_SIZE}" fill="#ffffff">${escapeXml(name)}</text>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><defs><clipPath id="circle"><circle cx="${centre.x}" cy="${centre.y}" r="${radius}"/></clipPath></defs><rect width="${WIDTH}" height="${HEIGHT}" fill="#0a0a0a"/><circle cx="${centre.x}" cy="${centre.y}" r="${radius}" fill="#ffffff"/>${image}${label}</svg>`;
}

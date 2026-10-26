import { loadFont } from "@remotion/fonts";
import { cancelRender, staticFile } from "remotion";

/**
 * The same faces as the site: Rubik for text in English and Arabic, Geist Mono for code. Rubik
 * comes as two variable files (300 to 900), one per script, each claiming its letters through
 * its unicode range so both answer to the one family. Files and OFL licenses live in
 * public/shared/fonts/.
 *   "Hiring" → rubik/latin.woff2;  "مطور" → rubik/arabic.woff2
 */
const faces = [
	{
		family: "Rubik",
		file: "rubik/latin.woff2",
		weight: "300 900",
		unicodeRange:
			"U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212",
	},
	{
		family: "Rubik",
		file: "rubik/arabic.woff2",
		weight: "300 900",
		unicodeRange: "U+0600-06FF, U+0750-077F, U+0870-08FF, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC",
	},
	{ family: "Geist Mono", file: "geist/mono.woff2", weight: "100 900", unicodeRange: undefined },
];

// Loaded once, on import. loadFont holds every frame until its face is ready.
Promise.all(
	faces.map(({ family, file, weight, unicodeRange }) =>
		loadFont({ family, url: staticFile(`shared/fonts/${file}`), weight, unicodeRange }),
	),
).catch(cancelRender);

/** The stacks text() sets: Arabic inside code falls back to Rubik. */
export const fontFamily = {
	sans: "Rubik, Arial, sans-serif",
	mono: '"Geist Mono", Rubik, ui-monospace, monospace',
};

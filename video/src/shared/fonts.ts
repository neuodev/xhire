import { loadFont } from "@remotion/fonts";
import { cancelRender, staticFile } from "remotion";

/**
 * The same faces as web: Geist for Latin, IBM Plex Sans Arabic for Arabic (Geist has no
 * Arabic glyphs), in DESIGN.md's weights. Files and OFL licenses live in public/shared/fonts/.
 */
const faces = [
	{ family: "Geist", file: "geist/sans.woff2", weight: "100 900" },
	{ family: "Geist Mono", file: "geist/mono.woff2", weight: "100 900" },
	{ family: "IBM Plex Sans Arabic", file: "arabic/400.woff2", weight: "400" },
	{ family: "IBM Plex Sans Arabic", file: "arabic/500.woff2", weight: "500" },
	{ family: "IBM Plex Sans Arabic", file: "arabic/600.woff2", weight: "600" },
];

// Loaded once, on import. loadFont holds every frame until its face is ready.
Promise.all(
	faces.map(({ family, file, weight }) =>
		loadFont({ family, url: staticFile(`shared/fonts/${file}`), weight }),
	),
).catch(cancelRender);

export const fontFamily = {
	sans: 'Geist, "IBM Plex Sans Arabic", Arial, sans-serif',
	mono: '"Geist Mono", "IBM Plex Sans Arabic", ui-monospace, monospace',
};

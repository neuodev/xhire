import { createContext, useContext } from "react";
import { z } from "zod";
import { LanguageSchema } from "@/projects/explainer/language";
import { ThemeSchema } from "@/shared/theme";

/**
 * The explainer comes in two shapes from the same scenes, animation and timing:
 *   landscape  1920x1080, for LinkedIn and the website
 *   portrait   1080x1920, for Reels, Shorts and TikTok
 * Every scene takes `format` (and `theme`, theme.ts) as props, and Stage hands the format down
 * so any part can ask with useFormat() and pick its portrait layout.
 */
export const FormatSchema = z.enum(["landscape", "portrait"]);

export type Format = z.infer<typeof FormatSchema>;

/** The props of the film and of each scene: which shape, theme and language to draw. */
export const VersionPropsSchema = z.strictObject({
	format: FormatSchema,
	theme: ThemeSchema,
	language: LanguageSchema,
});

export type VersionProps = z.infer<typeof VersionPropsSchema>;

export const FRAMES: Record<Format, { width: number; height: number }> = {
	landscape: { width: 1920, height: 1080 },
	portrait: { width: 1080, height: 1920 },
};

/**
 * Where portrait visuals may sit, so the apps' buttons, usernames and descriptions never cover
 * them: x 140 to 940 and y 260 to 1240, an 800 by 980 box centred on x 540, y 750. Captions
 * sit just below it (CAPTION in components/captions.tsx); nothing else goes past y 1240.
 */
export const SAFE = { left: 140, right: 940, top: 260, bottom: 1240 };

export const SAFE_CENTRE = { x: (SAFE.left + SAFE.right) / 2, y: (SAFE.top + SAFE.bottom) / 2 };

export const FormatContext = createContext<Format>("landscape");

export function useFormat(): Format {
	return useContext(FormatContext);
}

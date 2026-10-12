import type { Locale } from "@/i18n/config";
import type { Theme } from "@/theme/config";

export type Scheme = Exclude<Theme, "system">;

/**
 * The explainer in the public xhire-assets R2 bucket, one render per language and theme:
 * en and dark is video/explainer/en-dark.mp4. Each language has its own voice-over, hence its
 * own length.
 */
export const VIDEO = {
	length: { ar: "1:09", en: "1:15" } satisfies Record<Locale, string>,
	src: (locale: Locale, scheme: Scheme) =>
		`https://assets.xhire.net/video/explainer/${locale}-${scheme}.mp4`,
};

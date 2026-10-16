/** DESIGN.md's tokens as inline styles, since email clients drop stylesheets. */
import type { Localized } from "@xhire/common";
import type { CSSProperties } from "react";

/** DESIGN.md's colours. */
export const COLORS = {
	ink: "#171717",
	body: "#4d4d4d",
	mute: "#8f8f8f",
	hairline: "#ebebeb",
	canvas: "#fafafa",
	elevated: "#ffffff",
};

/** DESIGN.md's spacing scale. */
export const SPACING = { sm: "12px", md: "16px", lg: "24px", xl: "32px" };

/** DESIGN.md's `rounded.md`, for cards. */
export const CARD_RADIUS = "12px";

/**
 * The web's fonts, falling back to Arial: emails load no web fonts. Each text style sets it,
 * since Outlook does not pass fonts into nested tables.
 */
const FONT_FAMILY = 'Geist, "IBM Plex Sans Arabic", Arial, sans-serif';

/** DESIGN.md's `heading-md`. */
const heading: CSSProperties = {
	margin: `0 0 ${SPACING.sm}`,
	fontFamily: FONT_FAMILY,
	fontSize: "20px",
	lineHeight: "28px",
	fontWeight: 600,
	color: COLORS.ink,
};

/** `heading-md`, with letter-spacing in English only: it pulls Arabic's joined letters apart. */
export const HEADING: Localized<CSSProperties> = {
	ar: heading,
	en: { ...heading, letterSpacing: "-0.4px" },
};

/** DESIGN.md's `body-lg`. */
export const BODY: CSSProperties = {
	margin: 0,
	fontFamily: FONT_FAMILY,
	fontSize: "16px",
	lineHeight: "24px",
	color: COLORS.body,
};

/** DESIGN.md's `body-sm`. */
export const CAPTION: CSSProperties = {
	margin: 0,
	fontFamily: FONT_FAMILY,
	fontSize: "12px",
	lineHeight: "16px",
	color: COLORS.mute,
};

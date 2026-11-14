import type { CSSProperties, ReactNode } from "react";
import { parse } from "yaml";
import { z } from "zod";
import { fontFamily } from "@/shared/fonts";
import design from "@/shared/tokens.yaml";

/**
 * The videos' tokens, read from tokens.yaml by name (`color("canvas-elevated")`,
 * `text("display-xl")`).
 *
 * Their sizes are CSS pixels for a browser; a 1920x1080 frame fills a screen at about twice
 * that, so every size is doubled here. Colors are unchanged.
 *   heading-md 20px → 40 px on a 1920x1080 frame
 */
const SCALE = 2;

/**
 * A size token, read as a number of px on the 1920x1080 frame.
 *   "24px" → 48;  "-0.28px" → -0.56
 */
const Px = z
	.string()
	.regex(/^-?\d+(\.\d+)?px$/)
	.transform((value) => Number.parseFloat(value) * SCALE);

/** One typography token: its family, size, weight, line height and tracking. */
const TypographySchema = z.strictObject({
	fontFamily: z.string(),
	fontSize: Px,
	fontWeight: z.number(),
	lineHeight: Px,
	letterSpacing: z.union([Px, z.literal(0)]),
});

/** The whole file: every token group the videos read. */
const DesignSchema = z.strictObject({
	colors: z.record(z.string(), z.string()),
	typography: z.record(z.string(), TypographySchema),
	rounded: z.record(z.string(), Px),
	spacing: z.record(z.string(), Px),
});

/** Every token, parsed and checked once on import. */
const tokens = DesignSchema.parse(parse(design));

/** One token to find: its group (colors, spacing…), its name, and the kind named in the error. */
type Lookup<T> = {
	/** The group the token is in, by name. */
	group: Record<string, T>;
	/** The token's name, e.g. "lg". */
	name: string;
	/** What the group holds, for the error, e.g. "spacing". */
	kind: string;
};

/**
 * A token by name, or an error naming what is missing.
 *   lookup({ group: tokens.spacing, name: "lg", kind: "spacing" }) → 48
 *   lookup({ group: tokens.spacing, name: "huge", kind: "spacing" }) → throws
 *     'tokens.yaml has no spacing named "huge"'
 */
function lookup<T>({ group, name, kind }: Lookup<T>): T {
	/** Own keys only, so a name like "toString" fails instead of returning Object's method. */
	if (!Object.hasOwn(group, name)) throw new Error(`tokens.yaml has no ${kind} named "${name}"`);
	return group[name];
}

/**
 * Every video comes in a light theme (tokens.yaml's own palette) and a dark one. Each
 * composition takes `theme` as a prop and wraps itself in <Themed theme={theme}>, so Studio can
 * show both side by side and switch either from its props panel.
 */
export const ThemeSchema = z.enum(["light", "dark"]);

/** A video's theme: "light" or "dark". */
export type Theme = z.infer<typeof ThemeSchema>;

/**
 * The theme color() draws in. <Themed> sets it while the composition renders, before any part
 * below it asks for a colour. A module value rather than a React context, so color() keeps
 * working anywhere: in plain helpers, style objects and SVG attributes. That holds because
 * Studio and each render tab draw one composition at a time.
 */
let active: Theme = "light";

/** The theme the composition being drawn set with <Themed>: "light" until one does. */
export function currentTheme(): Theme {
	return active;
}

/**
 * Draws everything inside in `theme`. Put it at the top of a composition's component, around a
 * child component: colours read in the same component's JSX are computed before <Themed> runs.
 *   <Themed theme={theme}><Canvas /></Themed>               right: Canvas reads its colours later
 *   <Themed theme={theme}><div style={{ color: color("ink") }} /></Themed>   wrong: read too early
 */
export function Themed({ theme, children }: { theme: Theme; children?: ReactNode }) {
	active = theme;
	return children;
}

/**
 * The dark side of every colour that changes. tokens.yaml defines light only, so these follow
 * Geist's dark ladder, the same values as the website's dark theme (web/src/app/globals.css);
 * the tokens the website does not have take the matching Geist dark step. The brand accents
 * (cyan, violet, pink, magenta, warning and the gradient stops) read on both grounds and stay.
 * Example: color("ink") is #171717 in light and #ededed in dark.
 */
const DARK: Record<string, string> = {
	canvas: "#0a0a0a",
	"canvas-elevated": "#111111",
	hairline: "#2e2e2e",
	"hairline-soft": "#1a1a1a",
	ink: "#ededed",
	body: "#a1a1a1",
	faint: "#6e6e6e",
	primary: "#ededed",
	"on-primary": "#0a0a0a",
	link: "#52a8ff",
	"link-soft": "#0d2847",
	"link-deep": "#9ccbff",
	error: "#ff6166",
	"error-deep": "#ff9592",
	"warning-soft": "#2e1e05",
	"warning-deep": "#ffb224",
};

/**
 * A colour token in the active theme: tokens.yaml's value, or its DARK side in the dark theme
 * when it has one.
 *   color("ink") → "#171717" in light, "#ededed" in dark
 *   color("canvas-dark") → "#0a0a0a" in both, as DARK has no entry for it
 */
export function color(name: string): string {
	const light = lookup({ group: tokens.colors, name, kind: "color" });
	if (active === "light" || !Object.hasOwn(DARK, name)) return light;
	return DARK[name];
}

/**
 * A spacing token in px on the 1920x1080 frame.
 *   space("lg") → 24px × 2 = 48
 */
export function space(name: string): number {
	return lookup({ group: tokens.spacing, name, kind: "spacing" });
}

/**
 * A radius token in px on the 1920x1080 frame.
 *   radius("md") → 12px × 2 = 24
 */
export function radius(name: string): number {
	return lookup({ group: tokens.rounded, name, kind: "radius" });
}

/**
 * A typography token as a style, in Rubik or, for a Geist Mono token, in the mono stack.
 * Importing the font stacks loads the fonts.
 *   text("heading-md") → Rubik 40px, weight 600, line height 56px, tracking -0.8px
 */
export function text(name: string): CSSProperties {
	const style = lookup({ group: tokens.typography, name, kind: "typography" });
	const family = style.fontFamily.startsWith("Geist Mono") ? fontFamily.mono : fontFamily.sans;
	return {
		fontFamily: family,
		fontSize: style.fontSize,
		fontWeight: style.fontWeight,
		lineHeight: `${style.lineHeight}px`,
		letterSpacing: style.letterSpacing,
	};
}

/**
 * The 1px hairline every card and input is drawn with, in the current theme.
 *   border() → "2px solid #ebebeb" in light
 */
export function border(): string {
	return `${SCALE}px solid ${color("hairline")}`;
}

/**
 * The ring that edges a picture (a screen recording, a camera) on the dark canvas: a hairline
 * of `ring-dark` drawn just outside its box as a box-shadow, so it follows the box's rounded
 * corners and covers none of the picture.
 *   ring() → "0 0 0 2px #ffffff1f"
 */
export function ring(): string {
	return `0 0 0 ${SCALE}px ${color("ring-dark")}`;
}

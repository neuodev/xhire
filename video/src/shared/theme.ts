import design from "@repo/DESIGN.md";
import type { CSSProperties } from "react";
import { parse } from "yaml";
import { z } from "zod";
import { fontFamily } from "@/shared/fonts";

// The tokens in DESIGN.md's front matter, read from the file itself so videos follow it as it
// changes. Names are DESIGN.md's (`color("canvas-elevated")`, `text("display-xl")`).
//
// DESIGN.md's sizes are CSS pixels for a browser; a 1920x1080 frame fills a screen at about
// twice that, so every size is doubled here. Colors are unchanged.
const SCALE = 2;

const Px = z
	.string()
	.regex(/^-?\d+(\.\d+)?px$/)
	.transform((value) => Number.parseFloat(value) * SCALE);

// Not strict: DESIGN.md also serves web, so keys videos do not read (components, a new group,
// a typography property) must not break them. Every key read here is still validated.
const TypographySchema = z.object({
	fontFamily: z.string(),
	fontSize: Px,
	fontWeight: z.number(),
	lineHeight: Px,
	letterSpacing: z.union([Px, z.literal(0)]),
});

const DesignSchema = z.object({
	colors: z.record(z.string(), z.string()),
	typography: z.record(z.string(), TypographySchema),
	rounded: z.record(z.string(), Px),
	spacing: z.record(z.string(), Px),
});

function frontMatter(markdown: string): unknown {
	const yaml = /^---\r?\n(?<yaml>[\s\S]*?)\r?\n---\r?\n/.exec(markdown)?.groups?.yaml;
	if (yaml === undefined) throw new Error("DESIGN.md has no front matter");
	return parse(yaml);
}

const tokens = DesignSchema.parse(frontMatter(design));

type Lookup<T> = { group: Record<string, T>; name: string; kind: string };

function lookup<T>({ group, name, kind }: Lookup<T>): T {
	// Own keys only, so a name like "toString" fails instead of returning Object's method.
	if (!Object.hasOwn(group, name)) throw new Error(`DESIGN.md has no ${kind} named "${name}"`);
	return group[name];
}

// Which theme the videos are drawn in, picked when Studio starts or a render runs:
//   REMOTION_THEME=dark pnpm video dev
// Remotion hands REMOTION_-prefixed environment variables to the bundle. Unset, it is light,
// DESIGN.md's own palette.
const ThemeSchema = z.enum(["light", "dark"]);
export const theme = ThemeSchema.parse(process.env.REMOTION_THEME ?? "light");

// The dark side of every colour that changes. DESIGN.md defines light only, so these follow
// Geist's dark ladder, the same values as the website's dark theme (web/src/app/globals.css);
// the tokens the website does not have take the matching Geist dark step. The brand accents
// (cyan, violet, pink, magenta, warning and the gradient stops) read on both grounds and stay.
// Example: color("ink") is #171717 in light and #ededed in dark.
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

export function color(name: string): string {
	const light = lookup({ group: tokens.colors, name, kind: "color" });
	if (theme === "light" || !Object.hasOwn(DARK, name)) return light;
	return DARK[name];
}

export function space(name: string): number {
	return lookup({ group: tokens.spacing, name, kind: "spacing" });
}

export function radius(name: string): number {
	return lookup({ group: tokens.rounded, name, kind: "radius" });
}

// A typography token as a style. Importing the font stacks loads the fonts; Geist gives way to
// IBM Plex Sans Arabic for Arabic text.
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

// The 1px hairline every card and input is drawn with.
export const border = `${SCALE}px solid ${color("hairline")}`;

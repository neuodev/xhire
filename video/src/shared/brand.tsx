import blackArabicSource from "@repo/brand/black/arabic.svg";
import arabicText from "@repo/brand/black/arabic.svg?raw";
import blackHorizontalSource from "@repo/brand/black/horizontal.svg";
import horizontalText from "@repo/brand/black/horizontal.svg?raw";
import blackMarkSource from "@repo/brand/black/mark.svg";
import markText from "@repo/brand/black/mark.svg?raw";
import whiteArabicSource from "@repo/brand/white/arabic.svg";
import whiteHorizontalSource from "@repo/brand/white/horizontal.svg";
import whiteMarkSource from "@repo/brand/white/mark.svg";
import type { CSSProperties } from "react";
import { Img } from "remotion";
import { z } from "zod";
import { currentTheme } from "@/shared/theme";

/**
 * The logos from brand/, drawn from the files themselves (never redrawn, mirrored or
 * recoloured). Remotion's bundler serves each SVG as a file and hands back its URL. Each comes
 * in black for light grounds and white for dark ones, so the theme picks the file.
 */
const source = {
	horizontal: {
		black: z.string().parse(blackHorizontalSource),
		white: z.string().parse(whiteHorizontalSource),
	},
	arabic: {
		black: z.string().parse(blackArabicSource),
		white: z.string().parse(whiteArabicSource),
	},
	mark: {
		black: z.string().parse(blackMarkSource),
		white: z.string().parse(whiteMarkSource),
	},
};

/**
 * A brand file's size in its own units, from the viewBox in its text.
 *   '<svg … viewBox="0 0 72.858 75.284">…' → { width: 72.858, height: 75.284 }
 */
export function boxOf(svg: string): { width: number; height: number } {
	const [, width, height] = z
		.tuple([z.string(), z.coerce.number(), z.coerce.number()])
		.parse(svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/));
	return { width, height };
}

/**
 * A file's width over its height, so a logo set by its height keeps its shape.
 *   horizontal.svg, 345.017 x 103.538 → 3.33, so 40px tall → 133px wide
 */
function ratioOf(svg: string): number {
	const { width, height } = boxOf(svg);
	return width / height;
}

/** Each logo's width over its height, read from its file. */
const ratio = {
	horizontal: ratioOf(horizontalText),
	arabic: ratioOf(arabicText),
	mark: ratioOf(markText),
};

/** The logo's colour on the canvas: black in light, white in dark. */
function onCanvas(): "black" | "white" {
	if (currentTheme() === "dark") return "white";
	return "black";
}

/** Props of every logo: its height in px, and any style to add. */
type LogoProps = { height: number; style?: CSSProperties };

/**
 * The Converge mark alone, in the canvas's logo colour; `inverted` for a mark on an ink tile,
 * which flips with the theme too (white on near-black in light, black on near-white in dark).
 */
export function Mark({ height, inverted = false, style }: LogoProps & { inverted?: boolean }) {
	/**
	 * The file's colour: the canvas's, or the other one on an ink tile.
	 *   light canvas → black;  light canvas, inverted → white
	 */
	const tone = inverted === (onCanvas() === "black") ? "white" : "black";

	return (
		<Img
			src={source.mark[tone]}
			alt=""
			style={{ height, width: height * ratio.mark, display: "block", ...style }}
		/>
	);
}

/** The mark beside "Xhire", the default logo: for English captions and end cards. */
export function Logo({ height, style }: LogoProps) {
	return (
		<Img
			src={source.horizontal[onCanvas()]}
			alt="Xhire"
			style={{ height, width: height * ratio.horizontal, display: "block", ...style }}
		/>
	);
}

/** The mark beside "إكس هاير", for the captions and the end card. */
export function ArabicLogo({ height, style }: LogoProps) {
	return (
		<Img
			src={source.arabic[onCanvas()]}
			alt="إكس هاير"
			style={{ height, width: height * ratio.arabic, display: "block", ...style }}
		/>
	);
}

import arabicSource from "@repo/brand/black/arabic.svg";
import blackMarkSource from "@repo/brand/black/mark.svg";
import whiteMarkSource from "@repo/brand/white/mark.svg";
import type { CSSProperties } from "react";
import { Img } from "remotion";
import { z } from "zod";

// The logos from brand/, drawn from the files themselves (never redrawn, mirrored or
// recoloured). Remotion's bundler serves each SVG as a file and hands back its URL.
const source = {
	arabic: z.string().parse(arabicSource),
	blackMark: z.string().parse(blackMarkSource),
	whiteMark: z.string().parse(whiteMarkSource),
};

// Each file's width over its height, from its viewBox.
const ratio = {
	arabic: 661.563 / 137.297,
	mark: 82.463 / 75.284,
};

type LogoProps = { height: number; style?: CSSProperties };

// The Converge mark alone: black on light grounds, white on an ink tile.
export function Mark({ height, white = false, style }: LogoProps & { white?: boolean }) {
	return (
		<Img
			src={white ? source.whiteMark : source.blackMark}
			alt=""
			style={{ height, width: height * ratio.mark, display: "block", ...style }}
		/>
	);
}

// The mark beside "إكس هاير", for the captions and the end card.
export function ArabicLogo({ height, style }: LogoProps) {
	return (
		<Img
			src={source.arabic}
			alt="إكس هاير"
			style={{ height, width: height * ratio.arabic, display: "block", ...style }}
		/>
	);
}

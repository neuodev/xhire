import type { ReactNode } from "react";
import { AbsoluteFill } from "remotion";
import { type Format, FormatContext, type VersionProps } from "@/projects/explainer/format";
import { color, Themed } from "@/shared/theme";
import { arabic } from "@/shared/type";

type StageProps = VersionProps & { children?: ReactNode };

// The canvas every scene sits on, in the scene's theme and format: near-white (or near-black),
// right to left, Arabic body type. It hands the format to every part inside, which reads it
// with useFormat().
export function Stage({ format, theme, children }: StageProps) {
	return (
		<Themed theme={theme}>
			<Canvas format={format}>{children}</Canvas>
		</Themed>
	);
}

function Canvas({ format, children }: { format: Format; children?: ReactNode }) {
	return (
		<FormatContext.Provider value={format}>
			<AbsoluteFill
				style={{
					...arabic("body-lg"),
					background: color("canvas"),
					color: color("ink"),
					overflow: "hidden",
				}}
			>
				{children}
			</AbsoluteFill>
		</FormatContext.Provider>
	);
}

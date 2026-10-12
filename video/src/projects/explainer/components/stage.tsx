import type { ReactNode } from "react";
import { AbsoluteFill } from "remotion";
import { type Format, FormatContext, type VersionProps } from "@/projects/explainer/format";
import { Localized, prose } from "@/projects/explainer/language";
import { color, Themed } from "@/shared/theme";

type StageProps = VersionProps & { children?: ReactNode };

/**
 * The canvas every scene sits on, in the scene's theme, format and language: near-white (or
 * near-black), in Arabic right to left or English left to right. It hands the format to every
 * part inside, which reads it with useFormat().
 */
export function Stage({ format, theme, language, children }: StageProps) {
	return (
		<Themed theme={theme}>
			<Localized language={language}>
				<Canvas format={format}>{children}</Canvas>
			</Localized>
		</Themed>
	);
}

function Canvas({ format, children }: { format: Format; children?: ReactNode }) {
	return (
		<FormatContext.Provider value={format}>
			<AbsoluteFill
				style={{
					...prose("body-lg"),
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

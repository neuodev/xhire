import type { ReactNode } from "react";
import { AbsoluteFill } from "remotion";
import { arabic } from "@/projects/explainer/components/type";
import { color } from "@/shared/theme";

// The canvas every scene sits on: near-white, right to left, Arabic body type.
export function Stage({ children }: { children?: ReactNode }) {
	return (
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
	);
}

import type { ReactNode } from "react";
import { AbsoluteFill } from "remotion";
import { color } from "@/shared/theme";
import { arabic } from "@/shared/type";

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

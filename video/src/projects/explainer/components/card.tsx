import type { CSSProperties, ReactNode } from "react";
import { border, color, radius, space } from "@/shared/theme";

// DESIGN.md's floating shadow at video scale, for a card that lifts off the canvas.
export const float = "0 4px 4px rgba(0, 0, 0, 0.04), 0 16px 32px -8px rgba(0, 0, 0, 0.08)";

type CardProps = { children?: ReactNode; lifted?: boolean; style?: CSSProperties };

// DESIGN.md's feature card: white, hairline, 24px corners, flat unless lifted.
export function Card({ children, lifted = false, style }: CardProps) {
	return (
		<div
			style={{
				background: color("canvas-elevated"),
				border,
				borderRadius: radius("md"),
				padding: space("lg"),
				boxShadow: lifted ? float : "none",
				...style,
			}}
		>
			{children}
		</div>
	);
}

import type { CSSProperties, ReactNode } from "react";
import { border, color, currentTheme, radius, space } from "@/shared/theme";

/**
 * DESIGN.md's floating shadow at video scale, for a card that lifts off the canvas. A faint
 * shadow vanishes on a near-black canvas, so the dark one is deeper; the card's hairline does
 * most of the lifting there, as on Geist's dark surfaces.
 */
const FLOAT = {
	light: "0 4px 4px rgba(0, 0, 0, 0.04), 0 16px 32px -8px rgba(0, 0, 0, 0.08)",
	dark: "0 4px 4px rgba(0, 0, 0, 0.3), 0 16px 32px -8px rgba(0, 0, 0, 0.5)",
};
export function float(): string {
	return FLOAT[currentTheme()];
}

type CardProps = { children?: ReactNode; lifted?: boolean; style?: CSSProperties };

/** DESIGN.md's feature card: white, hairline, 24px corners, flat unless lifted. */
export function Card({ children, lifted = false, style }: CardProps) {
	return (
		<div
			style={{
				background: color("canvas-elevated"),
				border: border(),
				borderRadius: radius("md"),
				padding: space("lg"),
				boxShadow: lifted ? float() : "none",
				...style,
			}}
		>
			{children}
		</div>
	);
}

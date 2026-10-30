import type { ComponentProps } from "react";

/**
 * The agent's icon, Linear's agent cursor: an arrow pointing to the top-left, outlined at 1.5px,
 * its corners rounded. It is drawn on a 16-unit grid and sized by its width and height, or a
 * `size-*` class. It is never mirrored: a cursor points to the top-left in Arabic as well.
 *
 * Its shape is symmetric about the grid's diagonal. Its tip is at (2.75, 2.75). Its wings are
 * 11.2 down the diagonal from the tip and 4.6 to each side of it. The notch between them is at
 * 80% of their depth. Each corner is rounded by cutting it back along both edges and curving
 * through it: 1.4 at the tip, 1.2 at the wings, 1.6 at the notch.
 *   wings: 2.75 + 11.2 × 0.7071 ± 4.6 × 0.7071 → (13.92, 7.42) and (7.42, 13.92)
 *   notch: 2.75 + 0.8 × 11.2 × 0.7071 → (9.09, 9.09)
 */
export function AgentCursor(props: ComponentProps<"svg">) {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinejoin="round"
			aria-hidden="true"
			{...props}
		>
			<path d="M4.04 3.29L12.82 6.95Q13.92 7.42 12.79 7.81L10.6 8.56Q9.09 9.09 8.56 10.6L7.81 12.79Q7.42 13.92 6.95 12.82L3.29 4.04Q2.75 2.75 4.04 3.29Z" />
		</svg>
	);
}

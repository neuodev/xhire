import { cx } from "class-variance-authority";

// A person, drawn the way the video draws them: head and shoulders in a soft circle. Size it with
// `className`; `chosen` tints it blue, for the candidates who came out best.
export function Avatar({ className, chosen = false }: { className?: string; chosen?: boolean }) {
	return (
		<svg
			aria-hidden
			viewBox="0 0 40 40"
			className={cx(
				"shrink-0 rounded-full",
				chosen ? "bg-link-soft" : "bg-hairline-soft",
				className,
			)}
		>
			<g className={chosen ? "fill-link/50" : "fill-faint/60"}>
				<circle cx={20} cy={16} r={7} />
				<path d="M6 40a14 12 0 0 1 28 0z" />
			</g>
		</svg>
	);
}

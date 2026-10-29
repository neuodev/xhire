/**
 * Our spinner, for something under way (a button's action, a field saving, a dev command):
 * svg-spinners' "ring-resize" (github.com/n3r4zzurr0/svg-spinners, MIT), a ring whose arc grows,
 * runs round and shrinks while the whole ring turns (globals.css: animate-spinner-turn,
 * animate-spinner-arc). It draws in the text's colour and takes its size from `className`
 * (size-4 → 16px, its stroke 3/24 of that: 2px). It is decoration: what is under way is said
 * in words beside it, or in an sr-only line. Loading content is a skeleton, never this
 * (AGENTS.md, React).
 */
export function Spinner({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden className={className}>
			<g className="origin-center animate-spinner-turn">
				<circle
					cx="12"
					cy="12"
					r="9.5"
					strokeWidth="3"
					strokeLinecap="round"
					className="animate-spinner-arc"
				/>
			</g>
		</svg>
	);
}

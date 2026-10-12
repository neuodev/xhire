import { cx } from "class-variance-authority";

/**
 * DESIGN.md's one flourish: the mesh gradient, blooming behind the hero the way it does on the
 * video's end card. Five soft blobs drift slowly, out of step; it never takes clicks.
 */
export function Mesh({ className }: { className?: string }) {
	return (
		<div
			aria-hidden
			className={cx("pointer-events-none absolute -z-10 opacity-35 blur-[80px]", className)}
		>
			<span className="absolute start-[8%] top-[12%] h-3/5 w-2/5 animate-drift rounded-full bg-cyan" />
			<span className="absolute start-[26%] top-0 h-2/3 w-[42%] animate-drift rounded-full bg-develop [animation-delay:-4s]" />
			<span className="absolute start-[46%] top-[14%] h-3/5 w-2/5 animate-drift rounded-full bg-violet [animation-delay:-8s]" />
			<span className="absolute start-[62%] top-[4%] h-1/2 w-1/3 animate-drift rounded-full bg-pink opacity-70 [animation-delay:-2s]" />
			<span className="absolute start-[30%] top-[38%] h-2/5 w-[28%] animate-drift rounded-full bg-warning opacity-60 [animation-delay:-6s]" />
		</div>
	);
}

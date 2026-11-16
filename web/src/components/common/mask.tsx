import { cx } from "class-variance-authority";
import type { StaticImageData } from "next/image";

/**
 * A one-colour SVG file drawn through a mask: its shape, filled with the text colour around it,
 * so it follows the theme as an icon does.
 *   <Masked src={github} className="size-4" />
 */
export function Masked({ src, className }: { src: StaticImageData; className?: string }) {
	return (
		<span
			aria-hidden
			className={cx("inline-block bg-current", className)}
			style={{ mask: `url(${src.src}) center / contain no-repeat` }}
		/>
	);
}

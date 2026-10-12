import { cx } from "class-variance-authority";
import Image from "next/image";

import github from "@/components/landing/brands/github.svg";
import linkedin from "@/components/landing/brands/linkedin.svg";

/** The two brand marks the page names, from simple-icons (CC0), as files in brands/. */

/** LinkedIn in its own blue, the same on every background. */
export function LinkedIn({ className }: { className?: string }) {
	return <Image src={linkedin} alt="" className={className} />;
}

/**
 * GitHub's mark is a single colour, so it is drawn through a mask and takes the text colour
 * around it: ink on the page, white on an ink chip.
 */
export function GitHub({ className }: { className?: string }) {
	return (
		<span
			aria-hidden
			className={cx("inline-block bg-current", className)}
			style={{ mask: `url(${github.src}) center / contain no-repeat` }}
		/>
	);
}

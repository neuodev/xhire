import Image from "next/image";

import github from "@/components/brands/github.svg";
import google from "@/components/brands/google.svg";
import linkedin from "@/components/brands/linkedin.svg";
import { Masked } from "@/components/common/mask";

/**
 * The brand marks the app names (the landing page's scenes, an applicant's links, Continue with
 * Google), as files in brands/: GitHub's and LinkedIn's from simple-icons (CC0), Google's from its
 * sign-in branding.
 */

/**
 * LinkedIn in its own blue, the same on every background; `mono` draws it in the text colour
 * around it instead, beside other one-colour icons (an applicant's links, greyed with the rest).
 */
export function LinkedIn({
	className,
	mono,
}: {
	/** Its size and place. */
	className?: string;
	/** Whether it takes the text colour around it, not its blue. */
	mono?: boolean;
}) {
	if (mono === true) return <Masked src={linkedin} className={className} />;
	return <Image src={linkedin} alt="" className={className} />;
}

/**
 * GitHub's mark is a single colour, so it is drawn through a mask and takes the text colour
 * around it: ink on the page, white on an ink chip.
 */
export function GitHub({
	className,
}: {
	/** Its size and place. */
	className?: string;
}) {
	return <Masked src={github} className={className} />;
}

/** Google's "G" in its own four colours, as its sign-in branding asks, the same on every background. */
export function Google({
	className,
}: {
	/** Its size and place. */
	className?: string;
}) {
	return <Image src={google} alt="" className={className} />;
}

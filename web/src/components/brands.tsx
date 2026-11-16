import Image from "next/image";

import github from "@/components/brands/github.svg";
import linkedin from "@/components/brands/linkedin.svg";
import { Masked } from "@/components/common/mask";

/**
 * The brand marks the app names (the landing page's scenes, an applicant's links), from
 * simple-icons (CC0), as files in brands/.
 */

/**
 * LinkedIn in its own blue, the same on every background; `mono` draws it in the text colour
 * around it instead, beside other one-colour icons (an applicant's links, greyed with the rest).
 */
export function LinkedIn({ className, mono }: { className?: string; mono?: boolean }) {
	if (mono === true) return <Masked src={linkedin} className={className} />;
	return <Image src={linkedin} alt="" className={className} />;
}

/**
 * GitHub's mark is a single colour, so it is drawn through a mask and takes the text colour
 * around it: ink on the page, white on an ink chip.
 */
export function GitHub({ className }: { className?: string }) {
	return <Masked src={github} className={className} />;
}

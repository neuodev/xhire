/**
 * A candidate's photo, round, as DESIGN.md's user avatar (§7): edged with a 0.5px ring rather
 * than a border, so it stays light at the 18px of a list's line as at a profile's 32px.
 */

import { cx } from "class-variance-authority";
import Image from "next/image";

import type { Person } from "@/components/applicants/person";

/** The avatar's shape and ring, a photo and a blank one alike. */
const avatar = "shrink-0 rounded-full object-cover shadow-card";

/**
 * A candidate's Clerk photo, `size` px across, or a blank circle for a deleted account.
 * Decorative: their name sits beside it.
 */
export function Avatar({ person, size }: { person: Person | null; size: number }) {
	if (person === null) return <Blank size={size} />;
	return (
		<Image src={person.imageUrl} alt="" width={size} height={size} unoptimized className={avatar} />
	);
}

/** The blank circle in a deleted account's photo's place, as large as a photo would be. */
function Blank({ size }: { size: number }) {
	return <span style={{ width: size, height: size }} className={cx(avatar, "bg-hairline-soft")} />;
}

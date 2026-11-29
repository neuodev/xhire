/**
 * Someone's photo, round, as DESIGN.md's user avatar (§7): edged with a 0.5px ring rather than a
 * border, so it stays light at the 18px of a list's line as at a profile's 32px.
 */

import { cx } from "class-variance-authority";
import { UserRound } from "lucide-react";
import Image from "next/image";

import type { Person } from "@/components/applicants/person";

/** The avatar's shape and ring, a photo and a missing one alike. */
const avatar = "shrink-0 rounded-full object-cover shadow-card";

/** How much of a missing photo's circle its person icon fills: 18px → 12px, 32px → 21px. */
const ICON_SHARE = 2 / 3;

/**
 * Someone's photo, `size` px across, or a person icon for one with no photo or a deleted account.
 * Decorative: their name sits beside it.
 */
export function Avatar({
	person,
	size,
}: {
	/** Whose photo it is; null for a deleted account. */
	person: Person | null;
	/** Its width and height, in px. */
	size: number;
}) {
	if (person === null || person.imageUrl === null) return <EmptyAvatar size={size} />;
	return (
		<Image src={person.imageUrl} alt="" width={size} height={size} unoptimized className={avatar} />
	);
}

/**
 * A grey person icon in a missing photo's place, as large as a photo would be, as the call's
 * camera tile shows a missing face.
 */
export function EmptyAvatar({
	size,
}: {
	/** Its width and height, in px. */
	size: number;
}) {
	return (
		<span
			style={{ width: size, height: size }}
			className={cx(avatar, "flex items-center justify-center bg-hairline-soft text-mute")}
		>
			<UserRound size={Math.round(size * ICON_SHARE)} aria-hidden />
		</span>
	);
}

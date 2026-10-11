import { cx } from "class-variance-authority";
import Image from "next/image";

import type { Person } from "@/components/applicants/person";

const avatar = "shrink-0 rounded-full border border-hairline object-cover";

// A candidate's Clerk photo, or a blank circle for a deleted account. Decorative: their name
// sits beside it.
export function Avatar({ person, size }: { person: Person | null; size: number }) {
	if (person === null) return <Blank size={size} />;
	return (
		<Image src={person.imageUrl} alt="" width={size} height={size} unoptimized className={avatar} />
	);
}

function Blank({ size }: { size: number }) {
	return <span style={{ width: size, height: size }} className={cx(avatar, "bg-hairline-soft")} />;
}

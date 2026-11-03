import type { UserId } from "@xhire/common";
import { KeyRound } from "lucide-react";

import { Avatar } from "@/components/applicants/avatar";
import { Tooltip } from "@/components/common/tooltip";
import type { People } from "@/vault/read";

/** How wide a row's avatar is, in pixels: 24, as xsocial's owners are. */
const AVATAR_PX = 24;

/**
 * Who acted on a row's item, near its end, as Linear shows an issue's assignee: their Clerk photo,
 * a blank circle for an account deleted since; `label` says who and what on hover, and to screen
 * readers.
 *   <By people={people} userId="user_2Z8s…" label="Changed by Ahmed Ghait 4 days ago" />
 */
export function By({ people, userId, label }: { people: People; userId: UserId; label: string }) {
	const person = people[userId];
	return (
		<Tooltip content={label}>
			<span className="flex shrink-0">
				<Avatar person={person === undefined ? null : person} size={AVATAR_PX} />
				<span className="sr-only">{label}</span>
			</span>
		</Tooltip>
	);
}

/**
 * A token where a person would be, for an access a token made: a key in a circle the avatar's
 * size, its name and start on hover.
 */
export function ByToken({ label }: { label: string }) {
	return (
		<Tooltip content={label}>
			<span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-hairline bg-hairline-soft text-mute">
				<KeyRound className="size-3.5" aria-hidden />
				<span className="sr-only">{label}</span>
			</span>
		</Tooltip>
	);
}

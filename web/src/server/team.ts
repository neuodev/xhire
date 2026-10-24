import "server-only";

import { asUserId, type UserId } from "@xhire/common";

import { readManagement } from "@/auth/management";
import type { TeamMember } from "@/blog/authors";
import { readPeople } from "@/server/people";

/**
 * Who a post's editor offers as its authors, by name: every member of the management
 * organization (the list its guard already read, so no call more), and the post's own authors
 * who have left it since, so they still show, and can be taken off. Clerk is asked for those
 * only, and not at all when there are none.
 *   members Sara, Omar; authors [Sara, Mona (left)] → [Mona, Omar, Sara]
 */
export async function readTeam(authors: UserId[]): Promise<TeamMember[]> {
	const members = await readManagement();
	const former = await readPeople(authors.filter((id) => !members.has(id)));
	return [...members, ...former]
		.flatMap(([id, person]) => {
			const userId = asUserId(id);
			if (userId === null) return [];
			return [{ id: userId, ...person }];
		})
		.sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
}

/** What sorts someone: their name, else their email, else their id. */
function labelOf(member: TeamMember): string {
	return member.name ?? member.email ?? member.id;
}

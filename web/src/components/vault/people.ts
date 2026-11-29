import type { UserId } from "@xhire/common";

import type { PersonByUser } from "@/vault/read";

/**
 * Who someone is, as the vault's pages name them: their name, else their email, else `unknown`
 * (an account deleted since, or no one).
 *   { name: "Ahmed Ghait", … } → "Ahmed Ghait";  { name: null, email: "a@xhire.net" } → "a@xhire.net"
 */
export function nameOf({
	people,
	userId,
	unknown,
}: {
	people: PersonByUser;
	userId: UserId | null;
	unknown: string;
}): string {
	if (userId === null) return unknown;
	const person = people[userId];
	if (person === undefined) return unknown;
	if (person.name !== null) return person.name;
	if (person.email !== null) return person.email;
	return unknown;
}

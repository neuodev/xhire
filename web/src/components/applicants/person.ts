/** Someone as a page names them and shows their photo (Person), and the name it gives them. */

/** Someone as a page names them: their name, email and photo. */
export type Person = {
	/** Their full name; null until they give one. */
	name: string | null;
	/** Their email; null for none. */
	email: string | null;
	/** Their photo's address; null for none. */
	imageUrl: string | null;
};

/**
 * The name to show: their name, else their email, else `unnamed` (a deleted account):
 *   { name: "Galal Qassas", email: "galal@xhire.net" } → "Galal Qassas"
 *   { name: null, email: "galal@xhire.net" }           → "galal@xhire.net"
 *   null                                               → unnamed ("No name")
 */
export function displayName(person: Person | null, unnamed: string): string {
	if (person === null) return unnamed;
	return person.name ?? person.email ?? unnamed;
}

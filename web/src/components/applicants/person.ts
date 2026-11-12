/** Someone as a page names them: their name (null until they give one), email and photo (null for none). */
export type Person = { name: string | null; email: string | null; imageUrl: string | null };

// The name to show: the candidate's name, else their email, else "No name" (a deleted account).
export function displayName(person: Person | null, unnamed: string): string {
	if (person === null) return unnamed;
	return person.name ?? person.email ?? unnamed;
}

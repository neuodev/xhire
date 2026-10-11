// What a candidate's Clerk account holds of them (see server/people.ts). The name is null until
// they give one.
export type Person = { name: string | null; email: string | null; imageUrl: string };

// The name to show: the candidate's name, else their email, else "No name" (a deleted account).
export function displayName(person: Person | null, unnamed: string): string {
	if (person === null) return unnamed;
	return person.name ?? person.email ?? unnamed;
}

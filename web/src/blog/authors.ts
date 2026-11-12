/**
 * A post's byline: who wrote it, as publishing names them (by name only), and how the post's
 * page lists them.
 *
 *   bylineOf(["user_2a", "user_9f"], people) → [{ id: "user_2a", name: "Galal Adel" }, …]
 *   namesOf(["Galal Adel", "Omar Nabil"], "en") → "Galal Adel and Omar Nabil"
 */
import type { Locale, UserId } from "@xhire/common";

/** Someone as a page names them: their name (null until they give one), and photo (null for none). */
export type Someone = { name: string | null; imageUrl: string | null };

/**
 * Someone the post's editor can name an author: a member of the management organization, or an
 * author the post has who has left it since. Their name, else their email, names them; their
 * photo shows beside it in the editor only, never on the published post.
 */
export type TeamMember = Someone & { id: UserId; email: string | null };

/** An author as a byline names them. */
export type BylineAuthor = { id: UserId; name: string };

/**
 * The byline the post's authors make, in their order, each by their name. One the provider no
 * longer knows (a deleted account), or who never gave a name, is left out, as nothing would name
 * them.
 *   (["user_2a", "user_gone", "user_9f"], { user_2a: Galal, user_9f: Omar })  → [Galal, Omar]
 *   (["user_2a"], { user_2a: { name: null, … } })                             → []
 */
export function bylineOf(ids: UserId[], people: Map<UserId, Someone>): BylineAuthor[] {
	return ids.flatMap((id) => {
		const person = people.get(id);
		if (person === undefined || person.name === null) return [];
		return [{ id, name: person.name }];
	});
}

/**
 * The authors' names as one phrase, in the post's language, the way it lists people.
 *   (["Galal Adel"], "en")                → "Galal Adel"
 *   (["Galal", "Omar", "Hesham"], "en")   → "Galal, Omar, and Hesham"
 *   (["Galal", "Omar"], "ar")             → "Galal" and "Omar" joined by Arabic's "and" (U+0648)
 */
export function namesOf(names: string[], locale: Locale): string {
	return new Intl.ListFormat(locale, { type: "conjunction", style: "long" }).format(names);
}

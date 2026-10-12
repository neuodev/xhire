import { beats } from "@/projects/explainer/components/call/beats";
import { PEOPLE, type Person } from "@/projects/explainer/components/screening/people";
import { localized, pick } from "@/projects/explainer/language";

/**
 * A shortlist row: who it is, and, for the ones who deserve a call, their slot once the
 * others have left (0 top, 1 middle, 2 bottom).
 */
export type Entry = { person: Person; slot: number | null };

/**
 * The last five profiles the screening scene made, newest on top as its column left them.
 * Three deserve a call; the middle one of those, مصطفى, is the call we follow.
 */
const SLOTS = [0, null, 1, null, 2];

export const ENTRIES = localized((): Entry[] =>
	PEOPLE.slice(-SLOTS.length)
		.reverse()
		.map((person, order) => ({ person, slot: SLOTS.at(order) ?? null })),
);

/** The slot of the call we follow. */
export const FOCUS = 1;

/** The candidate whose CV the call checks: مصطفى زكي, full-stack engineer. */
export function candidate(): Person {
	const found = ENTRIES.find((entry) => entry.slot === FOCUS);
	if (!found) throw new Error("No shortlist row holds the focused slot");
	return found.person;
}

export type Verdict = "holds" | "inflated" | "pending";

/**
 * A line of the CV, what the call made of it, and the frame the dot carrying the question
 * leaves the voice (null for a line the call has not reached yet).
 */
export type Claim = { label: string; verdict: Verdict; asked: number | null };

export const CLAIMS = localized((): Claim[] => [
	{ label: "Node.js, 6 years", verdict: "holds", asked: beats.first },
	{ label: "Led a team of 8", verdict: "inflated", asked: beats.second },
	{ label: "System design", verdict: "pending", asked: null },
]);

/** What the call found about the inflated claim. */
export const FOUND = "Led 2, not 8";

/**
 * What Xhire asks about the inflated claim, shown under its voice. The first claim is checked
 * without one: a second question would be gone before it could be read.
 */
export function question(): string {
	return pick({ ar: "الفريق كان فيه كام واحد؟", en: "How big was the team?" });
}

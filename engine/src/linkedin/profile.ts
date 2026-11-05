/**
 * What we read of a candidate's public LinkedIn: the profile, and their posts and comments
 * from the last year. Plain data: the scrapers parse into these, the workflow passes them on,
 * and the questions and findings read them. No zod here, so the workflow bundle stays small.
 */

/**
 * A month on the timeline, as months since year 0: April 2024 is 2024 × 12 + 3 = 24291.
 * Spans are plain subtraction: January to December 2024 is 24299 − 24288 + 1 = 12 months.
 */
export type Month = number;

export const MONTHS_PER_YEAR = 12;

/** A month's number in "2024-04" is two digits. */
const MONTH_DIGITS = 2;

/** April 2024 (2024, 4) as a Month. */
export function toMonth(year: number, month: number): Month {
	return year * MONTHS_PER_YEAR + month - 1;
}

/** "2024-04" for April 2024: how a month reads in a finding's details. */
export function monthLabel(month: Month): string {
	const year = Math.floor(month / MONTHS_PER_YEAR);
	const number = String((month % MONTHS_PER_YEAR) + 1).padStart(MONTH_DIGITS, "0");
	return `${year}-${number}`;
}

/** LinkedIn's employment types, as our kebab-case values of its labels ("Full-time"). */
export const EMPLOYMENT_TYPES = [
	"full-time",
	"part-time",
	"self-employed",
	"freelance",
	"contract",
	"internship",
	"apprenticeship",
	"seasonal",
] as const;

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

/** One position in the experience section. `end` is null while it is current. */
export type Position = {
	title: string | null;
	company: string | null;
	/** Null when the profile states none, or one we do not know (a localised label). */
	type: EmploymentType | null;
	description: string | null;
	start: Month | null;
	end: Month | null;
};

export type School = {
	name: string | null;
	degree: string | null;
	start: Month | null;
	end: Month | null;
};

export type Recommendation = {
	writer: string | null;
	headline: string | null;
	text: string;
};

export type Profile = {
	username: string;
	headline: string | null;
	about: string | null;
	/** The photo's URL; null when there is none. */
	photo: string | null;
	/** When the account was created, in milliseconds since the epoch. */
	registeredAt: number | null;
	positions: Position[];
	schools: School[];
	skills: string[];
	recommendations: Recommendation[];
};

/** One of their own posts, or one they shared with their own commentary. */
export type Post = { text: string; postedAt: number };

/** One of their comments, with the post it answers. */
export type Comment = { text: string; postedAt: number; post: string | null };

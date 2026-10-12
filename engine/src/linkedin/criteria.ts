import type { Job } from "@xhire/db/schemas";

/**
 * NOTE: these criteria and the Seniority type live in the engine for now. Move them to
 * @xhire/common once something else needs them, such as web displaying a screening's
 * criteria and options, or the database sharing one Seniority with the engine.
 */

/**
 * The numbers of docs/algorithm/linkedin.md, in one place: change one here and in the doc
 * together, and bump VERSION, which every saved screening records.
 */
export const VERSION = 1;

/** A job's seniority, as the recruiter set it: "junior", "lead", … */
export type Seniority = NonNullable<Job["seniority"]>;

/** Each criterion's weight in points; they add up to 100. */
export const WEIGHTS = {
	"experience-relevance": 35,
	accomplishments: 20,
	stability: 15,
	completeness: 10,
	recommendations: 10,
	activity: 10,
} as const;

/**
 * Job history stability: the share of its points earned by the median months per employer,
 * in whole months, from `from` to `to`, both included (docs/algorithm/linkedin.md, "Job
 * history stability"). A median of 36 earns 100%; one of 14.5 (stints of 12 and 17 months)
 * counts as 14 and earns 25%.
 */
export const STABILITY = [
	{ from: 0, to: 8, share: 0, finding: "under-9-months" },
	{ from: 9, to: 14, share: 0.25, finding: "9-to-14-months" },
	{ from: 15, to: 23, share: 0.5, finding: "15-to-23-months" },
	{ from: 24, to: 35, share: 0.75, finding: "24-to-35-months" },
	{ from: 36, to: Number.POSITIVE_INFINITY, share: 1, finding: "36-months-or-more" },
] as const;

/**
 * Fewer points available than this (criteria skipped for want of anything to read) and the
 * profile is not scored: "not enough signal".
 */
export const MIN_AVAILABLE_POINTS = 50;

/** The score is out of this many points. */
export const MAX_SCORE = 100;

/** Stability is skipped for fewer employers than this: one employer is not a history. */
export const MIN_EMPLOYERS = 2;

/** Stability is skipped under this much experience: a short career is not an unstable one. */
export const MIN_EXPERIENCE_MONTHS = 24;

/**
 * A current stint counts for stability only once it is this long, so a new job does not pull
 * the median down.
 */
export const MIN_CURRENT_STINT_MONTHS = 12;

/** A complete profile lists at least this many skills. */
export const MIN_SKILLS = 5;

/**
 * New profile (docs/algorithm/linkedin.md, "Red flags"): an account younger than this, for a
 * job at mid-level or above.
 */
export const NEW_PROFILE_MONTHS = 6;

/**
 * Job hopping: this many short stints (under SHORT_STINT_MONTHS) ending within the last
 * JOB_HOPPING_WINDOW_MONTHS.
 */
export const JOB_HOPPING_STINTS = 3;

/** A finished stint shorter than this is short, for job hopping. */
export const SHORT_STINT_MONTHS = 12;

/** Job hopping counts the short stints that ended within this many months: 5 years. */
export const JOB_HOPPING_WINDOW_MONTHS = 60;

/** Gap: longer than this between two stints, with no other role or study covering it. */
export const MAX_GAP_MONTHS = 6;

/**
 * Experience mismatch: LinkedIn's experience and the years the candidate gave us differ by
 * more than this (a year).
 */
export const MAX_EXPERIENCE_DIFFERENCE_MONTHS = 12;

/**
 * An option Clef can pick: what the recruiter reads as the finding, and the share of the
 * criterion's points it earns. Clef sees only the description, never the share.
 */
export type Option = { description: string; share: number };

/** A spectrum of options, worst first, keyed by the finding's name. */
export type Spectrum = Record<string, Option>;

/** A spectrum as a question's options: each description under its name, without the shares. */
export function descriptions(spectrum: Spectrum): Record<string, string> {
	return Object.fromEntries(
		Object.entries(spectrum).map(([option, { description }]) => [option, description]),
	);
}

export const RELEVANCE: Spectrum = {
	unrelated: { share: 0, description: "No role close to the job applied to." },
	transferable: {
		share: 0.25,
		description: "Roles in another field, with skills that carry over to this job.",
	},
	adjacent: {
		share: 0.5,
		description: "A neighbouring role in the same field, such as QA for a backend job.",
	},
	"same-role-junior": {
		share: 0.75,
		description: "This role, but below the job's seniority.",
	},
	"same-role": { share: 1, description: "This role, at the job's seniority or above." },
};

export const ACCOMPLISHMENTS: Spectrum = {
	"titles-only": { share: 0, description: "Roles listed with no description." },
	duties: {
		share: 0.25,
		description: "What they were responsible for, not what came of it.",
	},
	"some-outcomes": { share: 0.6, description: "Results in a few roles, loosely stated." },
	"measured-outcomes": {
		share: 1,
		description: "Concrete results, with numbers or scale, across their roles.",
	},
};

export const ACTIVITY: Spectrum = {
	"off-field": { share: 0, description: "Nothing about their field." },
	surface: {
		share: 0.25,
		description: "Reshares and congratulations, little of their own.",
	},
	engaged: { share: 0.6, description: "Discusses the field with views of their own." },
	expert: {
		share: 1,
		description: "Explains and teaches; shows depth others learn from.",
	},
};

/** How much a recommendation can count, by who wrote it. The share here is that cap. */
export const RELATIONSHIPS: Spectrum = {
	"managed-directly": { share: 1, description: "Managed the candidate directly." },
	senior: { share: 0.8, description: "Was more senior, without managing the candidate." },
	client: { share: 0.7, description: "Was the candidate's client." },
	teammate: { share: 0.6, description: "Worked with the candidate on the same team." },
	reported: { share: 0.6, description: "Was managed by the candidate." },
	mentor: { share: 0.4, description: "Taught or mentored the candidate." },
	other: {
		share: 0.2,
		description: "Knew the candidate outside work, or the relationship cannot be told.",
	},
};

/**
 * The caps for the job's seniority. Someone the candidate managed says little of hands-on
 * work and a lot of leading, so they count in full only for leadership roles: 60% for a
 * senior job, 100% for a lead or principal one. Clef sees the same options either way.
 */
export function relationships(seniority: Seniority | null): Spectrum {
	if (seniority !== "lead" && seniority !== "principal") return RELATIONSHIPS;
	return { ...RELATIONSHIPS, reported: { ...RELATIONSHIPS.reported, share: 1 } };
}

export const QUALITY: Spectrum = {
	generic: { share: 0.2, description: "Praise anyone could get." },
	specific: { share: 0.6, description: "Names what the candidate did and how." },
	relevant: {
		share: 1,
		description: "Specific, about work that matters for the job applied to.",
	},
};

/** The photo is judged for a red flag, not points; the share is unused. */
export const PHOTO: Spectrum = {
	professional: {
		share: 1,
		description: "A clear photo of the candidate's face, on a plain or tidy background.",
	},
	casual: { share: 1, description: "The candidate's face is clear, in a casual setting." },
	"low-effort": {
		share: 0,
		description:
			"No face visible, cropped from a group, a busy background, or not a photo of a person.",
	},
};

/** At least this likely, and the photo raises the low-effort flag. */
export const LOW_EFFORT_PHOTO = 0.5;

/** Clef answers up to 64 questions a request: four for the profile, two per recommendation. */
export const MAX_RECOMMENDATIONS = 10;

/** The most posts we read, from the last year. */
export const MAX_POSTS = 20;

/** The most comments we read, from the last year. */
export const MAX_COMMENTS = 20;

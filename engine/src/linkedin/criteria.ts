/**
 * NOTE: these criteria live in the engine for now. Move them to @xhire/common once something
 * else needs them, such as web displaying a screening's questions and options.
 */

/**
 * The version of LinkedIn's screening, which every saved screening records. Bump it with any
 * change to a question, an option or a finding's threshold. Version 2 stopped scoring: Clef
 * answers questions, and our code measures the findings. Version 3 finds an empty profile.
 * Version 4 leaves a short role held alongside another job out of job hopping.
 */
export const VERSION = 4;

/**
 * New profile: an account younger than this, for a job at mid-level or above, in months.
 */
export const NEW_PROFILE_MONTHS = 6;

/**
 * Job hopping: this many short stints (under SHORT_STINT_MONTHS) ending within the last
 * JOB_HOPPING_WINDOW_MONTHS, not counting one held alongside another job.
 */
export const JOB_HOPPING_STINTS = 3;

/** A finished stint shorter than this is short, for job hopping, in months. */
export const SHORT_STINT_MONTHS = 12;

/** Job hopping counts the short stints that ended within this many months: 5 years. */
export const JOB_HOPPING_WINDOW_MONTHS = 60;

/** Gap: longer than this between two stints, with no other role or study covering it, in months. */
export const MAX_GAP_MONTHS = 6;

/**
 * Experience mismatch: LinkedIn's experience and the years the candidate gave us differ by
 * more than this (a year), in months.
 */
export const MAX_EXPERIENCE_DIFFERENCE_MONTHS = 12;

/**
 * Each question's options, worst first where there is an order, keyed by the answer's name.
 * Clef reads the descriptions; the report keeps Clef's probability for every option.
 */

/** What their own posts and comments show of their field. */
export const ACTIVITY = {
	"off-field": "Nothing about their field.",
	surface: "Reshares and congratulations, little of their own.",
	engaged: "Discusses the field with views of their own.",
	expert: "Explains and teaches; shows depth others learn from.",
};

/** Who a recommendation's writer was to the candidate. */
export const RELATIONSHIPS = {
	"managed-directly": "Managed the candidate directly.",
	senior: "Was more senior, without managing the candidate.",
	client: "Was the candidate's client.",
	teammate: "Worked with the candidate on the same team.",
	reported: "Was managed by the candidate.",
	mentor: "Taught or mentored the candidate.",
	other: "Knew the candidate outside work, or the relationship cannot be told.",
};

/** How specific a recommendation is, and how relevant to the job. */
export const QUALITY = {
	generic: "Praise anyone could get.",
	specific: "Names what the candidate did and how.",
	relevant: "Specific, about work that matters for the job applied to.",
};

/** How the profile photo presents them. */
export const PHOTO = {
	professional: "A clear photo of the candidate's face, on a plain or tidy background.",
	casual: "The candidate's face is clear, in a casual setting.",
	"low-effort":
		"No face visible, cropped from a group, a busy background, or not a photo of a person.",
};

/** Whether the employers and dates on LinkedIn agree with the CV's. */
export const TIMELINE = {
	consistent: "The same employers, with dates that agree to within a few months.",
	"minor-differences":
		"Small differences: a role on one and not the other, or dates a few months apart.",
	contradictions:
		"Employers or dates that cannot both be true: overlapping jobs, roles years apart, or employers missing from one.",
};

/** Whether the role titles on LinkedIn agree with the CV's. */
export const TITLES = {
	consistent: "The same titles, or the same roles in other words.",
	"minor-differences": "Titles worded differently, or one a step apart in seniority.",
	contradictions:
		"Titles that cannot both be true: a different role, or a seniority more than a step apart.",
};

/** Clef answers up to 64 questions a request: five for the profile, two per recommendation. */
export const MAX_RECOMMENDATIONS = 10;

/** The most posts we read, from the last year: 5, as each costs us an Apify item. */
export const MAX_POSTS = 5;

/**
 * The most comments we read, from the last year, when they are read. They are not for now
 * (workflows/application/linkedin.ts): analysis skips them, though reading them still works.
 */
export const MAX_COMMENTS = 10;

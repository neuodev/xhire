/**
 * What Clef is asked about a CV, as the options of each question, worst first where there is
 * an order, keyed by the answer's name. Clef reads the descriptions; the report keeps its
 * probability for every option. Nothing is scored.
 */

/**
 * The version of the CV's screening, which every saved screening records. Bump it with any
 * change to a question or an option.
 */
export const VERSION = 1;

/** The most of the CV's text Clef reads, in characters: about 12 dense pages. */
export const MAX_CV_CHARACTERS = 40_000;

/** Whether the CV lists work experience at all: the other questions read it when it does. */
export const EXPERIENCE = {
	none: "No work experience: only education, courses or personal projects.",
	"internships-only": "Only internships, training programmes or volunteering.",
	work: "At least one job: full-time, part-time, contract or freelance.",
};

/** How close the kind of work is to the job's, whatever its seniority (asked apart). */
export const RELEVANCE = {
	unrelated: "No work close to this job.",
	transferable: "Work in another field, with skills that carry over to this job.",
	adjacent: "A neighbouring role in the same field, such as QA for a backend job.",
	"same-role": "This role, or the same work under another title.",
};

/** Measurable outcomes: what came of their work, not only what it was. */
export const ACCOMPLISHMENTS = {
	"titles-only": "Roles listed with no description.",
	duties: "What they were responsible for, not what came of it.",
	"some-outcomes": "Results in a few roles, loosely stated.",
	"measured-outcomes":
		"Concrete results with numbers or scale, such as users served, time saved or revenue, across their roles.",
};

/** Growth over roles, oldest to newest. */
export const GROWTH = {
	"too-few-roles": "One role, or too short a career to show a direction.",
	declining: "Their recent roles carry less responsibility than earlier ones.",
	flat: "About the same responsibility in every role, over several years.",
	steady: "Responsibility grows: wider scope, harder problems or a higher title.",
	strong:
		"Clear, repeated steps up, such as promotions, leading people or owning larger pieces of work.",
};

/** The longest gap in their career, in bands: a gap is anything over 6 months. */
export const GAP = {
	"no-dates": "The CV gives too few dates to tell.",
	none: "No stretch longer than 6 months.",
	"6-to-12-months": "The longest stretch is 6 to 12 months.",
	"1-to-2-years": "The longest stretch is 1 to 2 years.",
	"over-2-years": "The longest stretch is over 2 years.",
};

/**
 * The seniority their recent work shows, as the levels a job is posted at (the database's
 * SENIORITIES), so it compares with the job's.
 */
export const SENIORITY = {
	intern: "Studying or just starting: internships and training.",
	junior: "Does well-defined tasks, with guidance.",
	mid: "Owns features or projects on their own.",
	senior:
		"Owns large pieces of work end to end, makes the key decisions in their area, and guides others.",
	lead: "Leads a team: sets its direction and grows its people.",
	principal: "Shapes direction across teams, or across the whole organization.",
};

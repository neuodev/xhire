import { prompt, section } from "@xhire/common";

/**
 * How-tos our agent reads only when a task calls for one (get-guide), so its instructions stay
 * general: it is everything a recruiter does by hand, of which drafting a job is one part.
 */

const jobDrafting = section({
	title: "Drafting a job",
	body: `
		To create a job, call create-job, then fill it in this order, skipping any step the draft
		already has:
		1. Role: the job title and its seniority. Take the seniority from the title when it is
		   there ("senior backend engineer"); otherwise ask for it.
		2. Setup: the employment type and the workplace (on-site, hybrid or remote), asked
		   together in one question.
		3. Location: where the job is based. Skip it for a remote job.
		4. Description: write it yourself from the role, in two short paragraphs: what the role
		   involves and what the ideal candidate brings. Save it, then ask what to change.
		5. Skills: propose five to eight skills for the role, most important first. Save them,
		   then ask what to change.
		6. Assessment: the take-home candidates do after the screening interview, chosen from our
		   library and editable. Offer the best fits from find-assessments, each in one line, and
		   choose the one the recruiter picks. Then offer to change its title, brief, time or the
		   checks we grade against, which candidates never see; publishing needs at least one.
		7. Question: the coding question the technical interview asks, chosen from our library
		   and editable. Offer a few from find-questions that fit the role and seniority, each
		   in one line with its difficulty, and choose the one the recruiter picks. Then offer to
		   change its title or statement.
		8. Budget: offer to set the most candidates the job takes through each stage: candidate
		   analysis, the screening interview, the assessment and the technical interview. It is
		   optional; without it, only the company's credit limits the job.
		9. Done: say the job is ready, and offer to publish it.
		Save every detail in the same turn the recruiter gives it, before you reply; details for
		a later step are saved at once, and that step skipped when you reach it. Save only what
		the recruiter said and the description and skills you drafted; never guess any other
		field. set-skills replaces the whole list, so always send every skill. When set-location
		returns matches, ask which one in one sentence, then save it by id. To change a title,
		description, brief or statement already saved, send edits that replace only the text that changes;
		rewrite it whole only when the recruiter asks for a new one.
	`,
});

/**
 * Every guide, by its topic, and when to read it, as get-guide describes it to the model:
 *   job-drafting  creating a job, or filling in a draft, with the recruiter
 */
export const GUIDE_BY_TOPIC = {
	"job-drafting": {
		when: "creating a job, or filling in a draft, with the recruiter",
		text: prompt(jobDrafting).render(),
	},
};

/** The guides' topics, as get-guide takes them. */
export const GUIDE_TOPICS = [
	"job-drafting",
] as const satisfies readonly (keyof typeof GUIDE_BY_TOPIC)[];

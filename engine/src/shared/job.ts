import { render, section } from "@xhire/common";
import type { Job } from "@xhire/db/schemas";

import { truncateNullable } from "@/shared/text";

/**
 * The job every source of an application is analyzed against, and the section that opens the
 * text Clef reads about any of them: LinkedIn's (linkedin/state.ts) and the CV's (cv/state.ts).
 */

/** A job's seniority, as the recruiter set it: "junior", "lead", … */
export type Seniority = NonNullable<Job["seniority"]>;

/**
 * The job a source is read against: what the recruiter wrote, with its skills named in
 * English, the language most profiles and CVs are in.
 */
export type JobBrief = {
	role: string | null;
	description: string | null;
	seniority: Seniority | null;
	skills: string[];
};

/** The most of the job's description Clef reads, in characters. */
const MAX_DESCRIPTION_CHARACTERS = 4_000;

/** The job's section of the text Clef reads, headed "# Job": questions refer to it as @job. */
export const jobSection = section({
	id: "job",
	title: "Job",
	body: `
		The job the candidate applied to.

		Role: {role}
		Seniority: {seniority}
		Skills: {skills}

		{description}
	`,
	variables: {
		role: render.optionalString("(not given)"),
		seniority: render.optionalString("(not given)"),
		skills: render.array(undefined, "(none)", ", "),
		description: render.optionalString("(no description)"),
	},
});

/** The values jobSection renders, from the brief: its description cut to fit. */
export function buildJobValues({ role, seniority, skills, description }: JobBrief) {
	return {
		role,
		seniority,
		skills,
		description: truncateNullable({ text: description, max: MAX_DESCRIPTION_CHARACTERS }),
	};
}

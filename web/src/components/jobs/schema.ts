import type { Locale } from "@xhire/common";
import {
	ChosenLocationSchema,
	ChosenSkillSchema,
	chosenLocation,
	EMPLOYMENT_TYPES,
	type JobDetails,
	locationLabel,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The job form's values: what the recruiter edits and what Save sends. Text fields are
 * strings, empty while undecided; the server stores empty as null.
 */
export const JobFormSchema = z.strictObject({
	role: z.string(),
	/** Markdown, from the rich-text editor. */
	description: z.string(),
	seniority: z.enum(SENIORITIES).nullable(),
	employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
	workplace: z.enum(WORKPLACES).nullable(),
	/** The address as typed, and the place picked from the suggestions, if one was. */
	location: z.strictObject({ text: z.string(), picked: ChosenLocationSchema.nullable() }),
	/**
	 * In order: skills picked from the suggestions, and text typed in, which saving matches to
	 * the catalogue or adds as the organization's own.
	 */
	skills: z.array(z.union([ChosenSkillSchema, z.strictObject({ typed: z.string().min(1) })])),
});

export type JobForm = z.infer<typeof JobFormSchema>;

/** A form field shows an undecided value as empty text. */
function toText(value: string | null): string {
	if (value === null) return "";
	return value;
}

/** The job's place as the address field shows it, in the recruiter's language. */
function toLocation(location: JobDetails["location"], locale: Locale): JobForm["location"] {
	if (location === null) return { text: "", picked: null };
	const picked = chosenLocation(location);
	return { text: locationLabel(picked, locale), picked };
}

export function toJobForm(job: JobDetails, locale: Locale): JobForm {
	return {
		role: toText(job.role),
		description: toText(job.description),
		seniority: job.seniority,
		employmentType: job.employmentType,
		workplace: job.workplace,
		location: toLocation(job.location, locale),
		skills: job.skills,
	};
}

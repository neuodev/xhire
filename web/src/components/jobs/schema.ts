import type { Locale } from "@xhire/common";
import {
	type Caps,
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

import { BudgetFormSchema, toBudgetForm } from "@/components/budgets/schema";

/** A draft's tabs: the job, the assessment its candidates take, and its technical question. */
export const DRAFT_TABS = ["job", "assessment", "question"] as const;

/** One of a draft's tabs. */
export type DraftTab = (typeof DRAFT_TABS)[number];

/** A published job's tabs on its own page: the job, its assessment, and its technical question. */
export const PUBLISHED_TABS = ["overview", "assessment", "question"] as const;

/** ?tab= as one of a published job's tabs; anything else opens the first. */
export const PublishedTabSchema = z.enum(PUBLISHED_TABS).catch("overview");

/** A published job's tab on its own page; its applicants have a page of their own. */
export type PublishedTab = z.infer<typeof PublishedTabSchema>;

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
	/** The most candidates the job takes through each stage, an empty field for no cap. */
	budget: BudgetFormSchema,
});

/** The job form's values (JobFormSchema). */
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

/** The job and its budget's caps as the form shows them, in the recruiter's language. */
export function toJobForm({
	job,
	capByStage,
	locale,
}: {
	job: JobDetails;
	capByStage: Caps;
	locale: Locale;
}): JobForm {
	return {
		role: toText(job.role),
		description: toText(job.description),
		seniority: job.seniority,
		employmentType: job.employmentType,
		workplace: job.workplace,
		location: toLocation(job.location, locale),
		skills: job.skills,
		budget: toBudgetForm(capByStage),
	};
}

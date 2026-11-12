import { z } from "zod";

import {
	type Comment,
	EMPLOYMENT_TYPES,
	type EmploymentType,
	type Month,
	type Position,
	type Post,
	type Profile,
	type School,
	toMonth,
} from "@/linkedin/profile";

/**
 * HarvestAPI's output (the Apify actors in index.ts), parsed into what we read. These are
 * z.object, not z.strictObject: the payloads carry dozens of fields we never read and
 * HarvestAPI adds more without notice, so unknown keys are dropped rather than refused. A
 * field we do read changing shape still fails the parse.
 *
 * A missing list (no skills section, no recommendations) is an empty one.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** { month: "Apr", year: 2024, text: "Apr 2024" }; { text: "Present" } for a current role. */
const DateSchema = z
	.object({ month: z.string().nullish(), year: z.number().int().nullish() })
	.nullish();

/**
 * A date as a Month; a missing month is the year's first for a start and its last for an end,
 * so "2020 – 2021" spans January 2020 to December 2021. Null without a year.
 */
function month(date: z.infer<typeof DateSchema>, edge: "start" | "end"): Month | null {
	if (!date?.year) return null;
	const edgeOfYear = toMonth(date.year, edge === "start" ? 1 : 12);
	if (!date.month) return edgeOfYear;
	const index = MONTHS.indexOf(date.month);
	if (index < 0) return edgeOfYear;
	return toMonth(date.year, index + 1);
}

/**
 * A LinkedIn label ("Full-time", "Self-employed") as our value: the label in lower case. Null
 * for none, or for a label we do not know, such as one localised on an Arabic profile.
 */
function employmentType(label: string | null | undefined): EmploymentType | null {
	if (!label) return null;
	const known = z.enum(EMPLOYMENT_TYPES).safeParse(label.toLowerCase());
	return known.success ? known.data : null;
}

export const PositionSchema = z
	.object({
		position: z.string().nullish(),
		companyName: z.string().nullish(),
		employmentType: z.string().nullish(),
		description: z.string().nullish(),
		startDate: DateSchema,
		endDate: DateSchema,
	})
	.transform(
		(item): Position => ({
			title: item.position ?? null,
			company: item.companyName ?? null,
			type: employmentType(item.employmentType),
			description: item.description ?? null,
			start: month(item.startDate, "start"),
			end: month(item.endDate, "end"),
		}),
	);

export const SchoolSchema = z
	.object({
		schoolName: z.string().nullish(),
		degree: z.string().nullish(),
		startDate: DateSchema,
		endDate: DateSchema,
	})
	.transform(
		(item): School => ({
			name: item.schoolName ?? null,
			degree: item.degree ?? null,
			start: month(item.startDate, "start"),
			end: month(item.endDate, "end"),
		}),
	);

/**
 * The relationship LinkedIn shows next to a recommendation is not in HarvestAPI's output;
 * Clef reads it from the text (linkedin/questions.ts, `relationship`).
 */
export const RecommendationSchema = z.object({
	givenBy: z.string().nullish(),
	givenByHeadline: z.string().nullish(),
	description: z.string().nullish(),
});

/**
 * An item is a profile when it names one; HarvestAPI answers a private or unknown profile
 * with an item that does not. Loose, so a named item passes whole, every field kept.
 */
export const NamedSchema = z.looseObject({ publicIdentifier: z.string().min(1) });

/** A profile item, whole: { publicIdentifier: "galal-ahmed", headline: "…", … }. */
export type NamedItem = z.infer<typeof NamedSchema>;

export const ProfileSchema = z
	.object({
		publicIdentifier: z.string().min(1),
		headline: z.string().nullish(),
		about: z.string().nullish(),
		photo: z.string().nullish(),
		registeredAt: z.iso.datetime({ offset: true }).nullish(),
		experience: z.array(PositionSchema).nullish(),
		education: z.array(SchoolSchema).nullish(),
		skills: z.array(z.object({ name: z.string() })).nullish(),
		receivedRecommendations: z.array(RecommendationSchema).nullish(),
	})
	.transform(
		(item): Profile => ({
			username: item.publicIdentifier,
			headline: item.headline || null,
			about: item.about || null,
			photo: item.photo || null,
			registeredAt: item.registeredAt ? Date.parse(item.registeredAt) : null,
			positions: item.experience ?? [],
			schools: item.education ?? [],
			skills: (item.skills ?? []).map(({ name }) => name),
			recommendations: (item.receivedRecommendations ?? []).flatMap((recommendation) => {
				if (!recommendation.description) return [];
				return [
					{
						writer: recommendation.givenBy ?? null,
						headline: recommendation.givenByHeadline ?? null,
						text: recommendation.description,
					},
				];
			}),
		}),
	);

export const PostSchema = z
	.object({
		content: z.string().nullish(),
		postedAt: z.object({ timestamp: z.number() }),
	})
	.transform((item): Post => ({ text: item.content ?? "", postedAt: item.postedAt.timestamp }));

export const CommentSchema = z
	.object({
		commentary: z.string().nullish(),
		createdAt: z.iso.datetime({ offset: true }),
		post: z.object({ content: z.string().nullish() }).nullish(),
	})
	.transform(
		(item): Comment => ({
			text: item.commentary ?? "",
			postedAt: Date.parse(item.createdAt),
			post: item.post?.content ?? null,
		}),
	);

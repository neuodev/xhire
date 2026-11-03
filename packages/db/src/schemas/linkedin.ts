import { ApplicationIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * What screening read of a candidate's LinkedIn for an application, as HarvestAPI's Apify
 * actors returned it (the linkedin_* tables): the profile, with its positions, schools, skills
 * and recommendations, and the posts and comments of the last year. Each part keeps the columns
 * we read and, in `raw`, its object exactly as the actor gave it, every field we do not read
 * included, so more can be read from it later without scraping again.
 */

/**
 * LinkedIn's employment types, as our kebab-case values of its labels ("Full-time"), as the
 * engine reads them (engine/src/linkedin/profile.ts, EMPLOYMENT_TYPES).
 */
export const LINKEDIN_EMPLOYMENT_TYPES = [
	"full-time",
	"part-time",
	"self-employed",
	"freelance",
	"contract",
	"internship",
	"apprenticeship",
	"seasonal",
] as const;

export type LinkedinEmploymentType = (typeof LINKEDIN_EMPLOYMENT_TYPES)[number];

/** An actor's object, whole: { "position": "Backend Engineer", "companyName": "Paymob", … }. */
export const RawSchema = z.json();

/** A month on a profile's timeline, as "2024-04"; null when the profile gives none. */
const MonthSchema = z
	.string()
	.regex(/^\d{4}-\d{2}$/u)
	.nullable();

/** The profile itself. */
export const LinkedinProfileSchema = z.strictObject({
	/** The name in its address: linkedin.com/in/<username>. */
	username: z.string().min(1),
	headline: z.string().nullable(),
	about: z.string().nullable(),
	/** The photo's URL. */
	photo: z.string().nullable(),
	/** When the account was created, in ms since the epoch. */
	registeredAt: z.number().int().nullable(),
	/** The item the profile actor returned, its lists below included. */
	raw: RawSchema,
});

/** A position in the experience section; `endMonth` is null while it is current. */
export const LinkedinPositionSchema = z.strictObject({
	title: z.string().nullable(),
	company: z.string().nullable(),
	/** Null when the profile states none, or one we do not know (a localised label). */
	employmentType: z.enum(LINKEDIN_EMPLOYMENT_TYPES).nullable(),
	description: z.string().nullable(),
	startMonth: MonthSchema,
	endMonth: MonthSchema,
	raw: RawSchema,
});

export const LinkedinSchoolSchema = z.strictObject({
	name: z.string().nullable(),
	degree: z.string().nullable(),
	startMonth: MonthSchema,
	endMonth: MonthSchema,
	raw: RawSchema,
});

export const LinkedinSkillSchema = z.strictObject({
	name: z.string().min(1),
	raw: RawSchema,
});

/** A recommendation the candidate received, every one, those with no text too. */
export const LinkedinRecommendationSchema = z.strictObject({
	/** Null when LinkedIn does not name them. */
	writer: z.string().nullable(),
	/** The writer's headline, such as "Engineering Manager at Paymob". */
	headline: z.string().nullable(),
	text: z.string().nullable(),
	raw: RawSchema,
});

/** One of their own posts, or one they shared with their commentary; empty text when none. */
export const LinkedinPostSchema = z.strictObject({
	text: z.string(),
	/** In ms since the epoch. */
	postedAt: z.number().int(),
	raw: RawSchema,
});

/** One of their comments on another's post, with that post's text when there is one. */
export const LinkedinCommentSchema = z.strictObject({
	text: z.string(),
	/** In ms since the epoch. */
	postedAt: z.number().int(),
	post: z.string().nullable(),
	raw: RawSchema,
});

/** Everything read of the LinkedIn for one application, each list in the actor's order. */
export const LinkedinScrapeSchema = z.strictObject({
	applicationId: ApplicationIdSchema,
	/** When the actors ran, in ms since the epoch. */
	fetchedAt: z.number().int(),
	profile: LinkedinProfileSchema,
	positions: z.array(LinkedinPositionSchema),
	schools: z.array(LinkedinSchoolSchema),
	skills: z.array(LinkedinSkillSchema),
	recommendations: z.array(LinkedinRecommendationSchema),
	posts: z.array(LinkedinPostSchema),
	comments: z.array(LinkedinCommentSchema),
});

export type LinkedinScrape = z.infer<typeof LinkedinScrapeSchema>;

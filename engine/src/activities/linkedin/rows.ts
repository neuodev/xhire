import type { ApplicationId } from "@xhire/common";
import { type LinkedinScrape, RawSchema } from "@xhire/db/node";
import { z } from "zod";

import {
	CommentSchema,
	PositionSchema,
	PostSchema,
	ProfileSchema,
	RecommendationSchema,
	SchoolSchema,
} from "@/activities/linkedin/schema";
import { type Month, monthLabel } from "@/linkedin/profile";

/**
 * HarvestAPI's items as the linkedin_* rows keep them (@xhire/db's models.linkedin): each part
 * with the columns we read, parsed as screening parses them (schema.ts), and its object as the
 * actor returned it in `raw`. Every item is kept, the ones screening leaves out too: a post
 * with no text, a recommendation with none.
 */

/** The lists of a profile item, each element as the actor returned it. */
const ListsSchema = z.object({
	experience: z.array(z.unknown()).nullish(),
	education: z.array(z.unknown()).nullish(),
	skills: z.array(z.unknown()).nullish(),
	receivedRecommendations: z.array(z.unknown()).nullish(),
});

/** A skill as the profile actor gives it: { name: "Go", … }. */
const SkillSchema = z.object({ name: z.string() });

/** What the three actors returned for an application, and when they ran. */
export type Scraped = {
	applicationId: ApplicationId;
	fetchedAt: number;
	/** The profile actor's item. */
	profile: unknown;
	/** The posts actor's items. */
	posts: readonly unknown[];
	/** The comments actor's items. */
	comments: readonly unknown[];
};

/**
 * The rows of what the actors returned. The items were parsed already, when they were scraped,
 * so a shape we do not read has failed there; this throws only on an item no actor gave.
 */
export function scrapeRows({
	applicationId,
	fetchedAt,
	profile,
	posts,
	comments,
}: Scraped): LinkedinScrape {
	const parsed = ProfileSchema.parse(profile);
	const lists = ListsSchema.parse(profile);
	return {
		applicationId,
		fetchedAt,
		profile: {
			username: parsed.username,
			headline: parsed.headline,
			about: parsed.about,
			photo: parsed.photo,
			registeredAt: parsed.registeredAt,
			raw: RawSchema.parse(profile),
		},
		positions: listed(lists.experience).map(positionRow),
		schools: listed(lists.education).map(schoolRow),
		skills: listed(lists.skills).flatMap(skillRow),
		recommendations: listed(lists.receivedRecommendations).map(recommendationRow),
		posts: posts.map(postRow),
		comments: comments.map(commentRow),
	};
}

/** A list the item may leave out, as an empty one. */
function listed(items: unknown[] | null | undefined): unknown[] {
	if (items === null || items === undefined) return [];
	return items;
}

/** A month as "2024-04"; null for none. */
function label(month: Month | null): string | null {
	if (month === null) return null;
	return monthLabel(month);
}

function positionRow(raw: unknown): LinkedinScrape["positions"][number] {
	const { title, company, type, description, start, end } = PositionSchema.parse(raw);
	return {
		title,
		company,
		employmentType: type,
		description,
		startMonth: label(start),
		endMonth: label(end),
		raw: RawSchema.parse(raw),
	};
}

function schoolRow(raw: unknown): LinkedinScrape["schools"][number] {
	const { name, degree, start, end } = SchoolSchema.parse(raw);
	return {
		name,
		degree,
		startMonth: label(start),
		endMonth: label(end),
		raw: RawSchema.parse(raw),
	};
}

/** A skill, or none for one with an empty name, which says nothing. */
function skillRow(raw: unknown): LinkedinScrape["skills"] {
	const { name } = SkillSchema.parse(raw);
	if (name.trim().length === 0) return [];
	return [{ name, raw: RawSchema.parse(raw) }];
}

function recommendationRow(raw: unknown): LinkedinScrape["recommendations"][number] {
	const { givenBy, givenByHeadline, description } = RecommendationSchema.parse(raw);
	return {
		writer: givenBy ?? null,
		headline: givenByHeadline ?? null,
		text: description ?? null,
		raw: RawSchema.parse(raw),
	};
}

function postRow(raw: unknown): LinkedinScrape["posts"][number] {
	const { text, postedAt } = PostSchema.parse(raw);
	return { text, postedAt, raw: RawSchema.parse(raw) };
}

function commentRow(raw: unknown): LinkedinScrape["comments"][number] {
	const { text, postedAt, post } = CommentSchema.parse(raw);
	return { text, postedAt, post, raw: RawSchema.parse(raw) };
}

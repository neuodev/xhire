import { ApplicationFailure } from "@temporalio/activity";
import type { ClefFiles } from "@xhire/common";
import { models } from "@xhire/db/node";
import { z } from "zod";
import { dataUrl } from "@/activities/linkedin/image";
import { type Scraped, scrapeRows } from "@/activities/linkedin/rows";
import {
	CommentSchema,
	type NamedItem,
	NamedSchema,
	PostSchema,
	ProfileSchema,
} from "@/activities/linkedin/schema";
import { runActor } from "@/clients/apify";
import type { CvDocument } from "@/cv/document";
import { MAX_COMMENTS, MAX_POSTS } from "@/linkedin/criteria";
import type { Comment, Post, Profile } from "@/linkedin/profile";
import { linkedinQuestions, readRecommendations } from "@/linkedin/questions";
import { renderLinkedinState } from "@/linkedin/state";
import type { JobBrief } from "@/shared/job";
import { type Judgement, judge } from "@/shared/judge";

/**
 * The LinkedIn activities: reading a profile, its posts and its comments through HarvestAPI's
 * Apify actors, and asking Clef about them.
 */

/** HarvestAPI's actors, one per thing we read. None needs a LinkedIn account. */
const ACTOR = {
	profile: "harvestapi/linkedin-profile-scraper",
	posts: "harvestapi/linkedin-profile-posts",
	comments: "harvestapi/linkedin-profile-comments",
} as const;

/** The profile scraper's mode we pay for: details, without looking for an email. */
const PROFILE_MODE = "Profile details no email ($4 per 1k)";

/** How far back posts and comments are read: the last year. */
const POSTED_WITHIN = "year";

/** The profile's address, which every actor takes. */
function profileUrl(username: string): string {
	return `https://www.linkedin.com/in/${encodeURIComponent(username)}`;
}

/**
 * HarvestAPI's items parsed, or a failure without retry: a payload in a shape we do not read
 * is the same on every attempt, so it needs a fix, not another run.
 */
function parseItems<T>(schema: z.ZodType<T>, items: unknown, what: string): T {
	const result = schema.safeParse(items);
	if (!result.success)
		throw ApplicationFailure.nonRetryable(
			`HarvestAPI's ${what} came in a shape we do not read: ${result.error.message}`,
			"LinkedinPayloadChanged",
		);
	return result.data;
}

/**
 * The item the profile actor returned, as it returned it; null when HarvestAPI could not read
 * one: a private profile, or a username that names none. Analysis then reports the LinkedIn as
 * unreadable. Only fetched here: parseAndSaveLinkedin reads it.
 */
export async function scrapeLinkedinProfile(username: string): Promise<NamedItem | null> {
	const items = await runActor(ACTOR.profile, {
		profileScraperMode: PROFILE_MODE,
		queries: [profileUrl(username)],
	});
	const named = NamedSchema.safeParse(items.at(0));
	if (!named.success) return null;
	return named.data;
}

/**
 * The items the posts actor returned, as it returned them: their posts from the last year, at
 * most MAX_POSTS, their own and the ones they shared with their own commentary; a plain repost
 * says nothing about them. Only fetched here: parseAndSaveLinkedin reads them.
 */
export async function scrapeLinkedinPosts(username: string): Promise<unknown[]> {
	return runActor(ACTOR.posts, {
		targetUrls: [profileUrl(username)],
		maxPosts: MAX_POSTS,
		postedLimit: POSTED_WITHIN,
		includeReposts: false,
		includeQuotePosts: true,
	});
}

/**
 * The items the comments actor returned, as it returned them: their comments on others' posts
 * from the last year, at most MAX_COMMENTS, each with the post it answers. Only fetched here:
 * parseAndSaveLinkedin reads them.
 */
export async function scrapeLinkedinComments(username: string): Promise<unknown[]> {
	return runActor(ACTOR.comments, {
		profiles: [profileUrl(username)],
		maxItems: MAX_COMMENTS,
		postedLimit: POSTED_WITHIN,
	});
}

/** What analysis reads of a LinkedIn: the profile, and the posts and comments with text. */
export type LinkedinRead = { profile: Profile; posts: Post[]; comments: Comment[] };

/**
 * Reads what the three actors returned, keeps it all in D1 (the linkedin_* tables, every field
 * of every item, in place of what an earlier analysis kept), and gives what analysis reads.
 * The reading happens here, in an activity, so the workflow only passes the items on and never
 * parses them, however often its history is replayed; and apart from the scrapes, so a failed
 * write is tried again without paying Apify again.
 *
 * A post or comment with no text is kept, but left out of what analysis reads, so it never
 * counts as activity. Items in a shape we do not read fail without retry, keeping nothing.
 */
export async function parseAndSaveLinkedin(scraped: Scraped): Promise<LinkedinRead> {
	const read: LinkedinRead = {
		profile: parseItems(ProfileSchema, scraped.profile, "profile"),
		posts: parseItems(z.array(PostSchema), scraped.posts, "posts")
			.filter(({ text }) => text.trim().length > 0)
			.slice(0, MAX_POSTS),
		comments: parseItems(z.array(CommentSchema), scraped.comments, "comments")
			.filter(({ text }) => text.trim().length > 0)
			.slice(0, MAX_COMMENTS),
	};
	await models.linkedin.keep(scrapeRows(scraped));
	return read;
}

/** The profile photo, as Clef takes it; null when there is none, or none we could fetch. */
async function photo(profile: Profile): Promise<string | null> {
	if (profile.photo === null) return null;
	return dataUrl(profile.photo);
}

/**
 * Asks Clef everything there is to ask about the profile, with the job and the CV next to it:
 * the questionnaire (linkedin/questions.ts) over the text (linkedin/state.ts), kept in the
 * bucket under `prompt`, and the photo. With nothing to ask (no CV to compare, no activity, no
 * recommendations, no photo) Clef is not called, nothing is kept, and the answers are empty.
 */
export async function judgeLinkedin({
	brief,
	profile,
	posts,
	comments,
	cv,
	files,
}: {
	brief: JobBrief;
	profile: Profile;
	posts: Post[];
	comments: Comment[];
	/** The CV they applied with, which the timeline and titles are compared with. */
	cv: CvDocument | null;
	/** Where the request's files are kept (storage in @xhire/common). */
	files: ClefFiles;
}): Promise<Judgement> {
	const recommendations = readRecommendations(profile);
	const image = await photo(profile);
	const questions = linkedinQuestions.render({ cv, posts, comments, recommendations, image });
	const read = renderLinkedinState({
		brief,
		linkedin: profile,
		cv,
		recommended: recommendations,
		posts,
		comments,
	});
	const images = image === null ? [] : [image];
	return judge({ files, state: read, questions, images });
}

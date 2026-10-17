import { ApplicationFailure } from "@temporalio/activity";
import { safe } from "@xhire/common";
import { z } from "zod";

import { dataUrl } from "@/activities/linkedin/image";
import {
	CommentSchema,
	NamedSchema,
	PostSchema,
	ProfileSchema,
} from "@/activities/linkedin/schema";
import { type Judgement, judge } from "@/activities/screening/judge";
import { runActor } from "@/clients/apify";
import type { CvDocument } from "@/cv/document";
import { MAX_COMMENTS, MAX_POSTS } from "@/linkedin/criteria";
import type { Comment, Post, Profile } from "@/linkedin/profile";
import { linkedinQuestions, readRecommendations } from "@/linkedin/questions";
import { state } from "@/linkedin/state";
import type { JobBrief } from "@/screening/job";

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
function parsed<T>(schema: z.ZodType<T>, items: unknown, what: string): T {
	const result = safe(() => schema.parse(items));
	if (result.errored())
		throw ApplicationFailure.nonRetryable(
			`HarvestAPI's ${what} came in a shape we do not read: ${result.error().message}`,
			"LinkedinPayloadChanged",
		);
	return result.unwrap();
}

/**
 * The profile, or null when HarvestAPI could not read one: a private profile, or a username
 * that names none. Screening then reports the LinkedIn as unreadable.
 */
export async function scrapeLinkedinProfile(username: string): Promise<Profile | null> {
	const items = await runActor(ACTOR.profile, {
		profileScraperMode: PROFILE_MODE,
		queries: [profileUrl(username)],
	});
	const item = items.at(0);
	if (!NamedSchema.safeParse(item).success) return null;
	return parsed(ProfileSchema, item, "profile");
}

/**
 * Their posts from the last year, at most MAX_POSTS: their own, and the ones they shared with
 * their own commentary; a plain repost says nothing about them. A post with no text is left
 * out, so it never counts as activity.
 */
export async function scrapeLinkedinPosts(username: string): Promise<Post[]> {
	const items = await runActor(ACTOR.posts, {
		targetUrls: [profileUrl(username)],
		maxPosts: MAX_POSTS,
		postedLimit: POSTED_WITHIN,
		includeReposts: false,
		includeQuotePosts: true,
	});
	return parsed(z.array(PostSchema), items, "posts")
		.filter(({ text }) => text.trim().length > 0)
		.slice(0, MAX_POSTS);
}

/**
 * Their comments on others' posts from the last year, at most MAX_COMMENTS, each with the post
 * it answers. A comment with no text is left out.
 */
export async function scrapeLinkedinComments(username: string): Promise<Comment[]> {
	const items = await runActor(ACTOR.comments, {
		profiles: [profileUrl(username)],
		maxItems: MAX_COMMENTS,
		postedLimit: POSTED_WITHIN,
	});
	return parsed(z.array(CommentSchema), items, "comments")
		.filter(({ text }) => text.trim().length > 0)
		.slice(0, MAX_COMMENTS);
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
	prompt,
}: {
	brief: JobBrief;
	profile: Profile;
	posts: Post[];
	comments: Comment[];
	/** The CV they applied with, which the timeline and titles are compared with. */
	cv: CvDocument | null;
	/** The key to keep the text Clef reads under (screening/prompts.ts). */
	prompt: string;
}): Promise<Judgement> {
	const recommendations = readRecommendations(profile);
	const image = await photo(profile);
	const questions = linkedinQuestions.render({ cv, posts, comments, recommendations, image });
	const read = state({
		brief,
		linkedin: profile,
		cv,
		recommended: recommendations,
		posts,
		comments,
	});
	const images = image === null ? [] : [image];
	return judge({ prompt, state: read, questions, images });
}

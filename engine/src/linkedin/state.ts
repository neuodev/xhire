import { prompt, render, section } from "@xhire/common";
import { MAX_CV_CHARACTERS } from "@/cv/criteria";
import type { CvDocument } from "@/cv/document";
import {
	type Comment,
	type Month,
	monthLabel,
	type Post,
	type Profile,
	type Recommendation,
} from "@/linkedin/profile";
import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import { truncateNullable, truncateText } from "@/shared/text";

/**
 * The text Clef reads (its "state"): the job, then everything we read of the candidate's
 * LinkedIn, with their CV to compare it with. Recommendations are numbered to match their
 * questions (questions.ts). Long texts are cut so everything stays inside Clef's 64K-token
 * context: about 10 posts and 10 comments of 1,500 characters each come to some 7.5K tokens,
 * and a CV cut at MAX_CV_CHARACTERS to at most some 20K.
 */

/** The most Clef reads of each text, in characters. */
const LIMIT = {
	about: 2_600,
	position: 1_500,
	recommendation: 1_500,
	post: 1_500,
	comment: 600,
	/** The post a comment answers, for context only. */
	answered: 300,
} as const;

/** The date part of an ISO timestamp: "2024-03-04" of "2024-03-04T09:30:00.000Z". */
const ISO_DATE_LENGTH = "2024-03-04".length;

/** A month: "2022-01", or "?" when it is not known. */
const month = render.custom((value: Month | null) => (value === null ? "?" : monthLabel(value)));

/** The month something ended: "2022-01", or "present" when it has not. */
const until = render.custom((value: Month | null) =>
	value === null ? "present" : monthLabel(value),
);

/** The day a post or comment was written: "2024-03-04". */
const day = render.custom((at: number) => new Date(at).toISOString().slice(0, ISO_DATE_LENGTH));

/** A text, truncated to `max` characters: 600 → "abc…" for a longer one. */
function truncated(max: number) {
	return render.custom((text: string) => truncateText({ text, max }));
}

/** Text that follows another only when it is there: ", BSc", or nothing. */
function following(format: (value: string) => string) {
	return render.custom((value: string | null) => (value === null ? "" : format(value)));
}

/**
 * - Senior Engineer at Acme (full-time), 2022-01 to present
 *   Led the payments team…
 */
const position = section({
	body: "- {title} at {company}{type}, {start} to {end}{description}",
	variables: {
		title: render.optionalString("(untitled role)"),
		company: render.optionalString("(unnamed company)"),
		type: following((type) => ` (${type})`),
		start: month,
		end: until,
		description: following((description) => {
			const text = truncateText({ text: description, max: LIMIT.position });
			return `\n  ${text.replaceAll("\n", "\n  ")}`;
		}),
	},
});

/** - Cairo University, BSc, 2014-09 to 2018-06 */
const school = section({
	body: "- {name}{degree}, {start} to {end}",
	variables: {
		name: render.optionalString("(unnamed school)"),
		degree: following((degree) => `, ${degree}`),
		start: month,
		end: month,
	},
});

/**
 * ## Recommendation 1
 *
 * From: Hesham, Engineering Manager
 *
 * He rebuilt our payouts service.
 */
const recommendation = section({
	level: 2,
	title: "Recommendation {n}",
	body: `
		From: {writer}{headline}

		{text}
	`,
	variables: {
		n: render.number(),
		writer: render.optionalString("(unnamed writer)"),
		headline: following((headline) => `, ${headline}`),
		text: truncated(LIMIT.recommendation),
	},
});

/** - 2026-10-15: How we shard Postgres */
const post = section({
	body: "- {postedAt}: {text}",
	variables: { postedAt: day, text: truncated(LIMIT.post) },
});

/** - 2026-10-15 on "Payments at scale": Agreed, idempotency keys help. */
const comment = section({
	body: "- {postedAt}{post}: {text}",
	variables: {
		postedAt: day,
		post: following((answered) => ` on "${truncateText({ text: answered, max: LIMIT.answered })}"`),
		text: truncated(LIMIT.comment),
	},
});

/** What they say about themselves on their profile. */
const profile = section({
	title: "Candidate's LinkedIn",
	body: `
		Headline: {headline}

		About:
		{about}

		Experience:
		{positions}

		Education:
		{schools}

		Skills: {candidateSkills}
	`,
	variables: {
		headline: render.optionalString("(none)"),
		about: render.optionalString("(none)"),
		positions: render.array(position, "(none)"),
		schools: render.array(school, "(none)"),
		candidateSkills: render.array(undefined, "(none)", ", "),
	},
});

/** The recommendations Clef is asked about, each numbered to match its question. */
const recommendations = section({
	title: "Recommendations",
	body: "{recommendations}",
	variables: { recommendations: render.array(recommendation, "(none)", "\n\n") },
});

/** What they have posted and commented lately. */
const activity = section({
	title: "Activity in the last 12 months",
	body: `
		Their posts:
		{posts}

		Their comments on others' posts:
		{comments}
	`,
	variables: {
		posts: render.array(post, "(none)"),
		comments: render.array(comment, "(none)"),
	},
});

/** The CV the timeline and titles are compared with; "(none)" when it has no text to read. */
const cv = section({
	id: "cv",
	title: "Candidate's CV",
	body: `
		The CV the candidate applied with, to compare with their LinkedIn, as read from its PDF:
		its layout is lost, and columns may run into each other.

		{cvText}
	`,
	variables: { cvText: render.optionalString("(none)") },
});

/** The text, which linkedin/questions.ts's questions are about. */
export const linkedinPrompt = prompt(jobSection, profile, cv, recommendations, activity);

/** The text Clef reads about this candidate's LinkedIn, each recommendation numbered from 1. */
export function renderLinkedinState({
	brief,
	linkedin,
	cv,
	recommended,
	posts,
	comments,
}: {
	/** The job it is read against. */
	brief: JobBrief;
	/** Their profile. */
	linkedin: Profile;
	/** The CV they applied with; null when it cannot be read. */
	cv: CvDocument | null;
	/** The recommendations Clef is asked about, in their order (questions.ts). */
	recommended: readonly Recommendation[];
	/** Their latest posts. */
	posts: readonly Post[];
	/** Their latest comments. */
	comments: readonly Comment[];
}): string {
	return linkedinPrompt.render({
		...buildJobValues(brief),
		cvText: cv === null ? null : truncateText({ text: cv.text, max: MAX_CV_CHARACTERS }),
		headline: linkedin.headline,
		about: truncateNullable({ text: linkedin.about, max: LIMIT.about }),
		positions: linkedin.positions,
		schools: linkedin.schools,
		candidateSkills: linkedin.skills,
		recommendations: recommended.map((item, index) => ({ ...item, n: index + 1 })),
		posts,
		comments,
	});
}

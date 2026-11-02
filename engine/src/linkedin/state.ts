import { prompt, render, section } from "@xhire/common";

import { MAX_CV_CHARACTERS } from "@/cv/criteria";
import type { CvDocument } from "@/cv/document";
import {
	type Comment,
	type Month,
	monthLabel,
	type Position,
	type Post,
	type Profile,
	type Recommendation,
	type School,
} from "@/linkedin/profile";
import { buildJobValues, cut, type JobBrief, jobSection } from "@/screening/job";

/**
 * The text Clef reads (its "state"): the job, then everything we read of the candidate's
 * LinkedIn, with their CV to compare it with. Recommendations are numbered to match their
 * questions (questions.ts). Long texts are cut so everything stays inside Clef's 64K-token
 * context: about 20 posts and 20 comments of 1,500 characters each come to some 15K tokens,
 * and a CV cut at MAX_CV_CHARACTERS to at most some 20K.
 */

const LIMIT = {
	about: 2_600,
	position: 1_500,
	recommendation: 1_500,
	post: 1_500,
	comment: 600,
	/** The post a comment answers, for context only. */
	answered: 300,
} as const;

function month(value: Month | null): string {
	if (value === null) return "?";
	return monthLabel(value);
}

/** The date part of an ISO timestamp: "2024-03-04" of "2024-03-04T09:30:00.000Z". */
const ISO_DATE_LENGTH = "2024-03-04".length;

/** "2024-03-04", the day a post or comment was written. */
function day(at: number): string {
	return new Date(at).toISOString().slice(0, ISO_DATE_LENGTH);
}

/**
 * - Senior Engineer at Acme (full-time), 2022-01 to present
 *   Led the payments team…
 */
function position({ title, company, type, description, start, end }: Position): string {
	const kind = type === null ? "" : ` (${type})`;
	const until = end === null ? "present" : month(end);
	const head = `- ${title ?? "(untitled role)"} at ${company ?? "(unnamed company)"}${kind}, ${month(start)} to ${until}`;
	if (description === null) return head;
	return `${head}\n  ${cut(description, LIMIT.position).replaceAll("\n", "\n  ")}`;
}

function school({ name, degree, start, end }: School): string {
	const what = degree === null ? "" : `, ${degree}`;
	return `- ${name ?? "(unnamed school)"}${what}, ${month(start)} to ${month(end)}`;
}

function recommendation({ writer, headline, text }: Recommendation, i: number): string {
	const from = [writer ?? "(unnamed writer)", headline].filter(Boolean).join(", ");
	return `## Recommendation ${i + 1}\n\nFrom: ${from}\n\n${cut(text, LIMIT.recommendation)}`;
}

function post({ text, postedAt }: Post): string {
	return `- ${day(postedAt)}: ${cut(text, LIMIT.post)}`;
}

function comment({ text, postedAt, post: answered }: Comment): string {
	const on = answered === null ? "" : ` on "${cut(answered, LIMIT.answered)}"`;
	return `- ${day(postedAt)}${on}: ${cut(text, LIMIT.comment)}`;
}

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

const recommendations = section({
	title: "Recommendations",
	body: "{recommendations}",
	variables: { recommendations: render.array(recommendation, "(none)", "\n\n") },
});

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

export function state({
	brief,
	linkedin,
	cv,
	recommended,
	posts,
	comments,
}: {
	brief: JobBrief;
	linkedin: Profile;
	/** The CV they applied with; null when it cannot be read. */
	cv: CvDocument | null;
	/** The recommendations Clef is asked about, in their order (questions.ts). */
	recommended: readonly Recommendation[];
	posts: readonly Post[];
	comments: readonly Comment[];
}): string {
	return linkedinPrompt.render({
		...buildJobValues(brief),
		cvText: cv === null ? null : cut(cv.text, MAX_CV_CHARACTERS),
		headline: linkedin.headline,
		about: linkedin.about === null ? null : cut(linkedin.about, LIMIT.about),
		positions: linkedin.positions,
		schools: linkedin.schools,
		candidateSkills: linkedin.skills,
		recommendations: recommended,
		posts,
		comments,
	});
}

import { prompt, render, section } from "@xhire/common";

import type { JobBrief } from "@/linkedin/job";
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

/**
 * The text Clef reads (its "state"): the job, then everything we read of the candidate's
 * LinkedIn. Recommendations are numbered to match their questions (questions.ts). Long texts
 * are cut so a full profile stays well inside Clef's 64K-token context: about 20 posts and 20
 * comments of 1,500 characters each come to some 15K tokens.
 */

const LIMIT = {
	description: 4_000,
	about: 2_600,
	position: 1_500,
	recommendation: 1_500,
	post: 1_500,
	comment: 600,
	/** The post a comment answers, for context only. */
	answered: 300,
} as const;

/** The text, cut to `max` characters with an ellipsis: cut("abcdef", 4) is "abc…". */
export function cut(text: string, max: number): string {
	if (text.length <= max) return text;
	return `${text.slice(0, max - 1)}…`;
}

/** A value the profile may not give, shown as such rather than left blank. */
function given(fallback: string) {
	return render.custom((value: string | null) => (value === null ? fallback : value));
}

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

const job = section({
	title: "Job",
	body: `
		The job the candidate applied to.

		Role: {role}
		Seniority: {seniority}
		Skills: {skills}

		{description}
	`,
	variables: {
		role: given("(not given)"),
		seniority: given("(not given)"),
		skills: render.array(undefined, "(none)", ", "),
		description: given("(no description)"),
	},
});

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
		headline: given("(none)"),
		about: given("(none)"),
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

const text = prompt(job, profile, recommendations, activity);

export function state({
	brief,
	linkedin,
	recommended,
	posts,
	comments,
}: {
	brief: JobBrief;
	linkedin: Profile;
	/** The recommendations Clef is asked about, in their order (questions.ts). */
	recommended: readonly Recommendation[];
	posts: readonly Post[];
	comments: readonly Comment[];
}): string {
	return text.render({
		role: brief.role,
		seniority: brief.seniority,
		skills: brief.skills,
		description: brief.description === null ? null : cut(brief.description, LIMIT.description),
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

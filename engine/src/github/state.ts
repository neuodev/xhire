import { prompt, render, section } from "@xhire/common";

import type { Repository } from "@/github/profile";
import { type JobBrief, jobSection, jobValues } from "@/screening/job";

/**
 * The text Clef reads about a GitHub (its "state"). To pick the repositories worth reading
 * closely: the job, then every repository they own, numbered to match the pick questions
 * (questions.ts), each with the opening of its README. 64 repositories come to some 20K tokens,
 * well inside Clef's 64K-token context.
 */

/** The date part of an ISO timestamp: "2026-10-16" of "2026-10-16T09:30:00.000Z". */
const ISO_DATE_LENGTH = "2026-10-16".length;

/** A time in ms since the epoch as its day: "2026-10-16". */
const day = render.custom((at: number) => new Date(at).toISOString().slice(0, ISO_DATE_LENGTH));

/** A list as "TypeScript, CSS"; "(none)" for an empty one. */
const list = render.array<string>(undefined, "(none)", ", ");

/**
 *   ## Repository 1: ledger
 *
 *   Description: Double-entry bookkeeping for small shops
 *   Languages: TypeScript, CSS
 *   …
 *   README, its opening:
 *   # Ledger …
 */
const repository = section({
	level: 2,
	title: "Repository {n}: {name}",
	body: `
		Description: {description}
		Languages: {languages}
		Topics: {topics}
		Homepage: {homepage}
		Stars: {stars}, forks: {forks}
		Created {createdAt}, last pushed {pushedAt}
		Archived: {archived}
		Template: {template}

		README, its opening:
		{readme}
	`,
	variables: {
		n: render.number(),
		name: render.string(),
		description: render.optionalString("(none)"),
		languages: list,
		topics: list,
		homepage: render.optionalString("(none)"),
		stars: render.number(),
		forks: render.number(),
		createdAt: day,
		pushedAt: day,
		archived: render.boolean("yes, read-only and no longer worked on", "no"),
		template: render.boolean("yes, others generate repositories from it", "no"),
		readme: render.optionalString("(none)"),
	},
});

const repositories = section({
	title: "Candidate's GitHub repositories",
	body: `
		The public repositories the candidate owns, forks left out, the latest pushed first.

		{repositories}
	`,
	variables: { repositories: render.array(repository, "(none)", "\n\n") },
});

const picking = prompt(jobSection, repositories);

/**
 *   pickState({ brief, repositories }) →
 *     # Job
 *     The job the candidate applied to. Role: Backend Engineer …
 *     # Candidate's GitHub repositories
 *     The public repositories the candidate owns … ## Repository 1: ledger …
 */
export function pickState({
	brief,
	repositories: listed,
}: {
	brief: JobBrief;
	repositories: readonly Repository[];
}): string {
	return picking.render({
		...jobValues(brief),
		// Each repository with its number; the section reads only the fields it names.
		repositories: listed.map((item, index) => ({ ...item, n: index + 1 })),
	});
}

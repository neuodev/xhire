/**
 * The assessments that fit a job best, from the words its role and skills share with each
 * assessment's title, focus, category and tags. A "Senior backend engineer" asking for Go and
 * PostgreSQL looks for "senior", "backend", "go" and "postgresql", and fits a hard assessment best.
 */

import type { AssessmentSummary } from "@/schemas/assessments";
import type { Job, JobDetails } from "@/schemas/jobs";

/** The most assessments suggested for a job. */
export const SUGGESTIONS = 3;

/** Words so common in roles and assessments that they would match almost every one. */
const GENERIC = new Set([
	"and",
	"developer",
	"engineer",
	"for",
	"in",
	"of",
	"software",
	"the",
	"to",
	"with",
]);

/** The difficulty that fits each seniority. */
const DIFFICULTY: Record<
	NonNullable<Job["seniority"]>,
	NonNullable<AssessmentSummary["difficulty"]>
> = {
	intern: "easy",
	junior: "easy",
	mid: "medium",
	senior: "hard",
	lead: "hard",
	principal: "hard",
};

/** What a job is matched by. */
export type JobTerms = Pick<JobDetails, "role" | "seniority" | "skills">;

/** The distinct words in these texts, less the generic ones: "Full-stack (React)" → full, stack, react. */
function words(texts: readonly (string | null)[]): Set<string> {
	const all = texts
		.filter((text) => text !== null)
		.flatMap((text) => text.toLowerCase().split(/[^a-z0-9]+/));
	return new Set(all.filter((word) => word !== "" && !GENERIC.has(word)));
}

/**
 * The ids of the assessments that fit the job best, at most SUGGESTIONS: the company's own
 * first, then by the job's words each matches, a difficulty fitting its seniority, and quality.
 * One that matches none of its words is never suggested, so a job with no role or skills yet
 * gets none.
 */
export function suggest(assessments: readonly AssessmentSummary[], job: JobTerms): string[] {
	const wanted = [...words([job.role, ...job.skills.map((skill) => skill.name.en)])];
	const difficulty = job.seniority === null ? null : DIFFICULTY[job.seniority];
	return assessments
		.map((assessment) => {
			const { id, orgId, title, focus, category, tags, quality } = assessment;
			const found = words([title, focus, category, tags].flat());
			return {
				id,
				own: Number(orgId !== null),
				matches: wanted.filter((word) => found.has(word)).length,
				fits: Number(difficulty !== null && assessment.difficulty === difficulty),
				// Only curated assessments have a quality, and the company's own sort apart from them.
				quality: quality ?? 0,
			};
		})
		.filter(({ matches }) => matches > 0)
		.sort(
			(a, b) => b.own - a.own || b.matches - a.matches || b.fits - a.fits || b.quality - a.quality,
		)
		.slice(0, SUGGESTIONS)
		.map(({ id }) => id);
}

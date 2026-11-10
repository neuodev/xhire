/**
 * Development only: what each entry of the inspector's side list (dev/inspector.tsx) is, in
 * words, from its id or path (server/inspect.ts): a record of D1 by what it holds, a model's
 * request by what it asks, a group of files by what they are. Each label is a message under
 * `inspect.entries`, with what varies in it as its values; a retried request's attempt is said
 * after it:
 *   analysis/cv                        → analysis { source: "cv" }        "CV analysis: result"
 *   github/repositories/ecart          → repositoryRequest { repo }      "GitHub analysis: reading ecart"
 *   interviews/screening/plan-attempt-2 → plan, attempt 2                "Plan, attempt 2"
 *   calls/screening                    → calls                           "Calls: transcripts and recordings"
 * A name none of them matches is shown as it is.
 */

/** An entry's label: its message, the values the message reads, and its attempt, if retried. */
export type EntryLabel = {
	/** Its message, under `inspect.entries`. */
	key: string;
	/** What the message reads. */
	values: Record<string, string>;
	/** Which attempt it is; null for a request not retried. */
	attempt: number | null;
};

/**
 * Each label's message, by the pattern of the names it is for, tried in order; a named group in
 * the pattern is a value of the message. Records come first, then requests, then files.
 */
const ENTRIES: readonly (readonly [pattern: RegExp, key: string])[] = [
	[/^application$/u, "application"],
	[/^applicant$/u, "applicant"],
	[/^model-usage$/u, "modelUsage"],
	[/^transactions$/u, "transactions"],
	[/^scraped\/linkedin$/u, "scrapedLinkedin"],
	[/^analysis\/(?<source>linkedin|cv|github)$/u, "analysis"],
	[/^interview\/(screening|technical)$/u, "interview"],
	[/^assessment\/submission$/u, "submission"],
	[/^assessment\/evaluation$/u, "evaluation"],
	[/^summaries\/(?<subject>[a-z]+)$/u, "summary"],
	[/^summary\/(?<subject>linkedin|cv|github)$/u, "summaryRequest"],
	[/^(?<subject>assessment)\/summary$/u, "summaryRequest"],
	[/^interviews\/(?<subject>screening|technical)\/summary$/u, "summaryRequest"],
	[/^linkedin$/u, "linkedinRequest"],
	[/^cv$/u, "cvRequest"],
	[/^github\/pick$/u, "pickRequest"],
	[/^github\/pull-requests$/u, "pullRequestsRequest"],
	[/^github\/repositories\/(?<repo>.+)$/u, "repositoryRequest"],
	[/^interviews\/[^/]+\/plan$/u, "plan"],
	[/^calls\/(screening|technical)$/u, "calls"],
	[/^assessment$/u, "evaluationRequest"],
	[/^assessment\/(?<file>.+)$/u, "archive"],
];

/** A retried request's name: the request's, then its attempt. "cv-attempt-2" → cv, 2. */
const ATTEMPT = /^(.+)-attempt-(\d+)$/u;

/**
 * The entry's label, from its id or path; null for a name none of ENTRIES matches, shown as it is.
 *   transactions           → { key: "transactions", values: {}, attempt: null }
 *   cv-attempt-2           → { key: "cvRequest", values: {}, attempt: 2 }
 *   something/unknown      → null
 */
export function entryLabel(name: string): EntryLabel | null {
	const { base, attempt } = attemptOf(name);
	const entry = ENTRIES.map(([pattern, key]) => ({ key, match: pattern.exec(base) })).find(
		({ match }) => match !== null,
	);
	if (entry === undefined || entry.match === null) return null;
	return { key: entry.key, values: { ...entry.match.groups }, attempt };
}

/**
 * A name without its attempt, and the attempt; null for a request not retried:
 *   cv-attempt-2  → { base: "cv", attempt: 2 }
 *   cv            → { base: "cv", attempt: null }
 */
function attemptOf(name: string): { base: string; attempt: number | null } {
	const retried = ATTEMPT.exec(name);
	if (retried === null) return { base: name, attempt: null };
	const [, base, attempt] = retried;
	if (base === undefined || attempt === undefined) return { base: name, attempt: null };
	return { base, attempt: Number(attempt) };
}

/**
 * GitHub's rate limits, as screening keeps to them. GitHub allows a token 5,000 REST requests and
 * 5,000 GraphQL points an hour (primary limits), and stops bursts on top of that: too many
 * requests at once or in a minute (secondary limits). Screening sends GitHub as much as it can,
 * one request at a time, and when GitHub says stop, it stops until GitHub says it may ask again:
 *
 *   activity (clients/github.ts)  a refused request fails at once with GITHUB_RATE_LIMITED,
 *                                 naming when GitHub may be asked again (`retryAt`)
 *   workflow (application/github.ts)  sleeps until then, a durable timer costing nothing while
 *                                 it waits, and calls the activity again
 *
 * Pure, so the workflow reads the failure the activity throws by the same name.
 */

/**
 * The failure a GitHub activity ends in when GitHub's rate limit stopped it. Its one detail is
 * when GitHub may be asked again, in ms since the epoch.
 */
export const GITHUB_RATE_LIMITED = "GithubRateLimited";

/**
 * How long to wait when GitHub does not say, in ms: a minute, as GitHub's documentation asks for
 * a secondary limit without a Retry-After.
 */
const DEFAULT_COOL_DOWN_MS = 60_000;

/** How long past GitHub's reset to ask again, in ms, so the request lands after it: a second. */
const RESET_MARGIN_MS = 1_000;

/** A second, in ms: Retry-After counts seconds, and X-RateLimit-Reset is in seconds since the epoch. */
const SECOND_MS = 1_000;

/**
 * When GitHub may be asked again, from the headers of the answer that refused a request, in ms
 * since the epoch (`now` too). Retry-After first, as GitHub's documentation asks; then the reset
 * of a limit with no request left; then a minute:
 *
 *   retry-after: "30"                                  → now + 30 s
 *   x-ratelimit-remaining: "0", x-ratelimit-reset: "R"  → R s since the epoch, + 1 s
 *   neither                                            → now + 60 s
 */
export function retryAt(headers: Record<string, unknown>, now: number): number {
	const after = seconds(headers["retry-after"]);
	if (after !== null) return now + after * SECOND_MS;
	const reset = seconds(headers["x-ratelimit-reset"]);
	if (headers["x-ratelimit-remaining"] === "0" && reset !== null)
		return reset * SECOND_MS + RESET_MARGIN_MS;
	return now + DEFAULT_COOL_DOWN_MS;
}

/** A header holding a whole number of seconds, as GitHub writes them; null for any other. */
function seconds(header: unknown): number | null {
	if (typeof header !== "string" || !/^\d+$/u.test(header)) return null;
	return Number(header);
}

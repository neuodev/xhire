import { route, type StaticRouteName } from "@xhire/common";
import type { SignUpType, UserType } from "@xhire/db/schemas";

/**
 * The page someone was on before signing in or up, which they come back to after: it rides in
 * ?redirectUrl=<path> from page to page (sign-in, sign-up, the code, onboarding), and each reads
 * it here, so a crafted link cannot send anyone off the site or to the other side's pages.
 */

/**
 * A page of ours to come back to, from a query's value: a path on this site, or null for anything
 * else, as another site, or a path a browser reads as one ("//evil.com", "/\evil.com").
 *   "/c/jobs/so6qEt0" → "/c/jobs/so6qEt0";  "https://evil.com" → null;  "//evil.com" → null
 */
export function readBack(value: unknown): string | null {
	if (typeof value !== "string" || !value.startsWith("/")) return null;
	if (value.startsWith("//") || value.startsWith("/\\")) return null;
	return value;
}

/**
 * The account a page belongs to, which sign-up opens on: a candidate's under /c/, a recruiter's
 * under /r/, neither elsewhere (null).
 *   "/c/jobs/so6qEt0" → "candidate";  "/r/jobs" → "recruiter";  "/blog" or null → null
 */
export function findPageType(back: string | null): SignUpType | null {
	if (back?.startsWith("/c/")) return "candidate";
	if (back?.startsWith("/r/")) return "recruiter";
	return null;
}

/**
 * Where an account of `type` goes once onboarded: the page it came from when that page is its
 * own side's, else its jobs.
 *   ("candidate", "/c/jobs/so6qEt0") → "/c/jobs/so6qEt0";  ("candidate", "/r/jobs") → "/c/jobs"
 *   ("recruiter", null)              → "/r/jobs"
 */
export function findReturn({ type, back }: { type: SignUpType; back: string | null }): string {
	if (findPageType(back) === type && back !== null) return back;
	if (type === "candidate") return route("cJobs");
	return route("rJobs");
}

/**
 * Where an account goes once signed in: back to the page it asked for, unless that is the other
 * side's, which sends it to its own jobs. Staff go as recruiters, whose side they use.
 *   ("candidate", "/c/jobs/so6qEt0") → "/c/jobs/so6qEt0";  ("candidate", "/r/jobs") → "/c/jobs"
 *   ("recruiter", "/blog/hiring")    → "/blog/hiring";     ("staff", "/admin/vault") → "/admin/vault"
 */
export function findLanding({ type, back }: { type: UserType; back: string | null }): string {
	if (back !== null && findPageType(back) === null) return back;
	return findReturn({ type: type === "candidate" ? "candidate" : "recruiter", back });
}

/**
 * A page, with the way back in its query when there is one:
 *   ("signIn", "/c/jobs") → "/sign-in?redirectUrl=%2Fc%2Fjobs";  ("signIn", null) → "/sign-in"
 */
export function routeBack(name: StaticRouteName, back: string | null): string {
	if (back === null) return route(name);
	return route(name, {}, { query: { redirectUrl: back } });
}

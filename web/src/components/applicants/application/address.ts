/**
 * Which part of an application the recruiter is reading lives in the URL's query, so a reload and
 * a shared link open the same part:
 *   /r/jobs/<id>/applicants/<applicationId>?tab=assessment&view=instructions
 * The first view of a tab, and the overview, are left out of the address.
 */

import { type ApplicationId, type JobId, route, STAGES } from "@xhire/common";
import { z } from "zod";

import type { SearchParams } from "@/components/common/query";

/** The application's tabs: its overview, then one per stage. */
export const APPLICATION_TABS = ["overview", ...STAGES] as const;

/** See APPLICATION_TABS. */
export type ApplicationTab = (typeof APPLICATION_TABS)[number];

/** What Candidate analysis read. */
export const ANALYSIS_VIEWS = ["cv", "linkedin", "github"] as const;

/** See ANALYSIS_VIEWS. */
export type AnalysisView = (typeof ANALYSIS_VIEWS)[number];

/** What the assessment holds. */
const ASSESSMENT_VIEWS = ["code", "instructions"] as const;

/** See ASSESSMENT_VIEWS. */
export type AssessmentView = (typeof ASSESSMENT_VIEWS)[number];

/** A tab's view. */
export type View = AnalysisView | AssessmentView;

/** The tab ?tab= asks for; the overview for none, or one we do not know. */
const TabSchema = z.enum(APPLICATION_TABS).catch("overview");

/** The analysis's view ?view= asks for; its first for none, or one we do not know. */
const AnalysisViewSchema = z.enum(ANALYSIS_VIEWS).catch("cv");

/** The assessment's view ?view= asks for; its first for none, or one we do not know. */
const AssessmentViewSchema = z.enum(ASSESSMENT_VIEWS).catch("code");

/** The part of the application being read: a tab, and its view for a tab with views. */
export type Address =
	| { tab: "overview" | "screening" | "technical"; view: null }
	| { tab: "analysis"; view: AnalysisView }
	| { tab: "assessment"; view: AssessmentView };

/**
 * The part a page's query asks for, anything we do not know falling back rather than failing the
 * page:
 *   {}                                         → overview
 *   { tab: "assessment", view: "instructions" } → assessment's instructions
 *   { tab: "analysis", view: "instructions" }   → analysis's CV
 *   { tab: "screening", view: "instructions" }  → screening, no view
 */
export function readAddress(params: SearchParams): Address {
	const tab = TabSchema.parse(params.tab);
	if (tab === "analysis") return { tab, view: AnalysisViewSchema.parse(params.view) };
	if (tab === "assessment") return { tab, view: AssessmentViewSchema.parse(params.view) };
	return { tab, view: null };
}

/** Every part of an application: each tab, at each of its views. */
export const ADDRESSES: readonly Address[] = [
	{ tab: "overview", view: null },
	...ANALYSIS_VIEWS.map((view): Address => ({ tab: "analysis", view })),
	{ tab: "screening", view: null },
	...ASSESSMENT_VIEWS.map((view): Address => ({ tab: "assessment", view })),
	{ tab: "technical", view: null },
];

/** A part's key among the others: assessment's instructions → "assessment/instructions". */
export function addressKey(address: Address): string {
	return `${address.tab}/${address.view}`;
}

/** A tab's views, in the order they show; none for a tab without any. */
export function viewsOf(tab: ApplicationTab): readonly View[] {
	if (tab === "analysis") return ANALYSIS_VIEWS;
	if (tab === "assessment") return ASSESSMENT_VIEWS;
	return [];
}

/**
 * The query opening a tab, at a view of it or its first (null), for route()'s `query`:
 *   overview, null             → {}
 *   analysis, null             → { tab: "analysis" }
 *   analysis, "cv"             → { tab: "analysis" }
 *   assessment, "instructions" → { tab: "assessment", view: "instructions" }
 */
export function addressQuery(tab: ApplicationTab, view: View | null): Record<string, string> {
	if (tab === "overview") return {};
	if (view === null || view === viewsOf(tab).at(0)) return { tab };
	return { tab, view };
}

/** Which application: its job's id, then its own. */
export type ApplicationIds = { id: JobId; applicationId: ApplicationId };

/** The address of a part of an application, on its page. */
export function addressHref(ids: ApplicationIds, tab: ApplicationTab, view: View | null): string {
	return route("rApplicant", ids, { query: addressQuery(tab, view) });
}

/**
 * A part's address, keeping the rest of the current query, the filters of the list it was opened
 * from:
 *   "/a?tab=analysis", tab=screening&state=todo → "/a?tab=analysis&state=todo"
 *   "/a", state=todo                            → "/a?state=todo"
 *   "/a?tab=analysis", tab=screening            → "/a?tab=analysis"
 */
export function keepFilters(href: string, current: URLSearchParams): string {
	const filters = new URLSearchParams(current);
	filters.delete("tab");
	filters.delete("view");
	const query = filters.toString();
	if (query === "") return href;
	return `${href}${href.includes("?") ? "&" : "?"}${query}`;
}

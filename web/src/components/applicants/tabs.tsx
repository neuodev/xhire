/**
 * A published job's toolbar of tabs, shared by its overview and its applicants, and the tab's
 * look, shared with a draft's steps (jobs/steps.tsx).
 */

import { type JobId, route } from "@xhire/common";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { useAmount } from "@/components/applications/salary";
import { Skeleton } from "@/components/common/skeleton";

/** A published job's tab. */
export type JobTab = "overview" | "assessment" | "question" | "applicants";

/**
 * A published job's tabs, as Linear's view tabs in the toolbar under the navbar (DESIGN.md §6):
 * its overview, its assessment and technical question when it has them (`assessment`,
 * `question`), and its applicants with their count; then, at the bar's end, the page's own
 * controls (`children`: the applicants' search and order).
 *
 *   (Overview) (Assessment) (Applicants 12)                        [⌕ Galal   ] [Newest ⌄]
 *   ──────────────────────────────────────────────────────────────────────────────────────
 */
export function JobTabs({
	jobId,
	count,
	current,
	assessment,
	question,
	children,
}: {
	jobId: JobId;
	count: number;
	current: JobTab;
	assessment: boolean;
	question: boolean;
	children?: ReactNode;
}) {
	const t = useTranslations("applicants.tabs");

	return (
		<div className={BAR}>
			<nav aria-label={t("label")} className={TABS}>
				<Tab href={route("rJob", { id: jobId })} current={current === "overview"}>
					{t("overview")}
				</Tab>
				<LinkedTab jobId={jobId} tab="assessment" show={assessment} current={current} />
				<LinkedTab jobId={jobId} tab="question" show={question} current={current} />
				<Tab href={route("rApplicants", { id: jobId })} current={current === "applicants"}>
					{t("applicants")}
					<Count count={count} />
				</Tab>
			</nav>
			<End>{children}</End>
		</div>
	);
}

/** How many applied, after the applicants' label, in grey as Linear's group counts: "12". */
function Count({ count }: { count: number }) {
	const amount = useAmount();
	return <span className="text-mute tabular-nums">{amount(count)}</span>;
}

/** The page's controls at the bar's end; nothing for a page without any. */
function End({ children }: { children: ReactNode }) {
	if (children === undefined || children === null) return null;
	return <div className="ms-auto flex items-center gap-2">{children}</div>;
}

/**
 * The tabs while their page loads, drawn as they are: their labels as they will show, the
 * applicants' count, not known yet, as a skeleton; on the applicants' tab, the search field at
 * the bar's end (`search`), as wide as FindField (224px).
 */
export function JobTabsSkeleton({
	current,
	search = false,
}: {
	current: "overview" | "applicants";
	search?: boolean;
}) {
	const t = useTranslations("applicants.tabs");
	return (
		<div aria-hidden className={BAR}>
			<span className={TABS}>
				<span aria-current={current === "overview"} className={TAB}>
					{t("overview")}
				</span>
				<span aria-current={current === "applicants"} className={TAB}>
					{t("applicants")}
					<Skeleton className="h-3 w-4" />
				</span>
			</span>
			<SearchSkeleton show={search} />
		</div>
	);
}

/** The search field at the bar's end while the page loads; none without one. */
function SearchSkeleton({ show }: { show: boolean }) {
	if (!show) return null;
	return <Skeleton className="ms-auto h-7 w-56 rounded-[8px]" />;
}

/**
 * The toolbar, the tabs and their skeleton alike: across the panel under the navbar, its hairline
 * under it, its content 24px from the panel's edge as the navbar's and the list's under it. A 28px
 * tab with 10px above and below makes it 48px high, as a list's bar of chips (common/list.tsx).
 */
const BAR = "flex flex-wrap items-center gap-2 border-b-[0.5px] border-panel-edge px-6 py-2.5";

/** The row of tabs in the bar, 4px apart as Linear's view tabs. */
const TABS = "flex items-center gap-1";

/**
 * A tab as Linear's view tab (DESIGN.md §2, §4); links, buttons and their skeleton alike: as tall
 * as an app button, its label inset as one's (28px, 10px), filled while not current (bg-tab),
 * ghost-hover while hovered, and the current one's own fill (tab-active), its label in ink.
 */
export const TAB =
	"flex h-7 items-center gap-2 rounded-pill bg-tab px-2.5 text-button-md text-body transition-colors duration-150 hover:bg-ghost-hover hover:text-ink aria-[current=page]:bg-tab-active aria-[current=page]:text-ink aria-[current=true]:bg-tab-active aria-[current=true]:text-ink aria-selected:bg-tab-active aria-selected:text-ink";

/** The tab of what the job links, its assessment or its question, for a job that has it. */
function LinkedTab({
	jobId,
	tab,
	show,
	current,
}: {
	jobId: JobId;
	tab: "assessment" | "question";
	show: boolean;
	current: JobTab;
}) {
	const t = useTranslations("applicants.tabs");
	if (!show) return null;
	return (
		<Tab href={route("rJob", { id: jobId }, { query: { tab } })} current={current === tab}>
			{t(tab)}
		</Tab>
	);
}

/** A tab linking to its page, marked while it is the one shown. */
function Tab({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
	return (
		<Link
			href={href}
			aria-current={current ? "page" : undefined}
			data-track="job-tab"
			className={TAB}
		>
			{children}
		</Link>
	);
}

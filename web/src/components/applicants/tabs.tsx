"use client";

/**
 * A published job's toolbar of tabs, shared by its overview and its applicants, and the tab's
 * look, shared with a draft's steps (jobs/steps.tsx).
 */

import { type JobId, route } from "@xhire/common";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { MouseEvent, ReactNode } from "react";

import { useAmount } from "@/components/applications/salary";
import { opensElsewhere } from "@/components/common/links";
import { Skeleton } from "@/components/common/skeleton";
import { PUBLISHED_TABS, type PublishedTab } from "@/components/jobs/schema";

/** A published job's tab. */
export type JobTab = PublishedTab | "applicants";

/**
 * A published job's tabs, as Linear's view tabs in the toolbar under the navbar (DESIGN.md §6):
 * its overview, its assessment, its technical question, and its applicants with their count; then,
 * at the bar's end, the page's own controls (`children`: the applicants' search, menus and view
 * switch). On the job's own page, which holds every tab but the applicants' (`inPlace`), those show
 * in place (Tab).
 *
 *   (Overview) (Assessment) (Technical question) (Applicants 12)  [⌕ Ahmed   ]  (≡) (⇄) │ (☰) (▥)
 *   ──────────────────────────────────────────────────────────────────────────────────────
 */
export function JobTabs({
	jobId,
	count,
	current,
	inPlace,
	children,
}: {
	jobId: JobId;
	count: number;
	current: JobTab;
	inPlace?: boolean;
	children?: ReactNode;
}) {
	const t = useTranslations("applicants.tabs");

	return (
		<div className={BAR}>
			<nav aria-label={t("label")} className={TABS}>
				{PUBLISHED_TABS.map((tab) => (
					<Tab key={tab} href={tabHref(jobId, tab)} current={current === tab} inPlace={inPlace}>
						{t(tab)}
					</Tab>
				))}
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

/** A hairline between groups of the bar's controls: the applicants' menus and their view switch. */
export function Divider() {
	return <span aria-hidden className="h-4 border-s-[0.5px] border-panel-edge" />;
}

/** The page's controls at the bar's end; nothing for a page without any. */
function End({ children }: { children: ReactNode }) {
	if (children === undefined || children === null) return null;
	return <div className="ms-auto flex items-center gap-2">{children}</div>;
}

/** Every tab of a published job. */
const JOB_TABS: readonly JobTab[] = [...PUBLISHED_TABS, "applicants"];

/**
 * The tabs while their page loads, drawn as they are: their labels, the applicants' count, not
 * known yet, as a skeleton, and `children` at the bar's end.
 */
export function JobTabsSkeleton({ current, children }: { current: JobTab; children?: ReactNode }) {
	const t = useTranslations("applicants.tabs");
	return (
		<div aria-hidden className={BAR}>
			<span className={TABS}>
				{JOB_TABS.map((tab) => (
					<span key={tab} aria-current={current === tab} className={TAB}>
						{t(tab)}
						<CountSkeleton tab={tab} />
					</span>
				))}
			</span>
			<End>{children}</End>
		</div>
	);
}

/** The applicants' count while it loads; the other tabs have none. */
function CountSkeleton({ tab }: { tab: JobTab }) {
	if (tab !== "applicants") return null;
	return <Skeleton className="h-3 w-4" />;
}

/**
 * The toolbar, the tabs and their skeleton alike: across the panel, pinned under the navbar as the
 * page scrolls, its hairline under it, its content 24px from the panel's edge as the navbar's and
 * the list's under it. 48px high, a 28px tab with 10px above and below, as a list's bar of chips
 * (common/list.tsx); the applicants' group headers stick under it (GroupHeader's `below`), above them.
 */
const BAR =
	"sticky top-11 z-[6] flex h-12 shrink-0 items-center gap-2 border-b-[0.5px] border-panel-edge bg-panel px-6";

/** The row of tabs in the bar, 4px apart as Linear's view tabs. */
const TABS = "flex items-center gap-1";

/**
 * A tab as Linear's view tab (DESIGN.md §2, §4); links, buttons and their skeleton alike: as tall
 * as an app button, its label inset as one's (28px, 10px), filled while not current (bg-tab),
 * ghost-hover while hovered, and the current one's own fill (tab-active), its label in ink.
 */
export const TAB =
	"flex h-7 items-center gap-2 rounded-pill bg-tab px-2.5 text-button-md text-body transition-colors duration-150 hover:bg-ghost-hover hover:text-ink aria-[current=page]:bg-tab-active aria-[current=page]:text-ink aria-[current=true]:bg-tab-active aria-[current=true]:text-ink aria-selected:bg-tab-active aria-selected:text-ink";

/** A tab's page: the job's, with the tab in ?tab= for any but the overview. */
function tabHref(jobId: JobId, tab: PublishedTab): string {
	if (tab === "overview") return route("rJob", { id: jobId });
	return route("rJob", { id: jobId }, { query: { tab } });
}

/**
 * A tab linking to its page, marked while it is the one shown. One already on the page (`inPlace`)
 * shows in place: its address replaces this one, which the page reads its tab from, so nothing is
 * fetched and a reload opens it. A click opening a new tab is left to the browser.
 */
function Tab({
	href,
	current,
	inPlace = false,
	children,
}: {
	href: string;
	current: boolean;
	inPlace?: boolean;
	children: ReactNode;
}) {
	/** Shows the tab in place, when it is on the page and the click is not for a new tab. */
	function show(event: MouseEvent<HTMLAnchorElement>) {
		if (!inPlace || opensElsewhere(event)) return;
		event.preventDefault();
		window.history.replaceState(null, "", href);
	}

	return (
		<Link
			href={href}
			aria-current={current ? "page" : undefined}
			data-track="job-tab"
			onClick={show}
			className={TAB}
		>
			{children}
		</Link>
	);
}

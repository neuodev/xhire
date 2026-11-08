"use client";

/** A published job's toolbar of tabs, shared by its overview and its applicants. */

import { type JobId, route } from "@xhire/common";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { useAmount } from "@/components/applications/salary";
import { Skeleton } from "@/components/common/skeleton";
import { BAR, TAB, TABS } from "@/components/common/tabs";
import { PUBLISHED_TABS, type PublishedTab } from "@/components/jobs/schema";

/** A published job's tab. */
export type JobTab = PublishedTab | "applicants";

/**
 * A published job's tabs, as Linear's view tabs in the toolbar under the navbar (DESIGN.md §6):
 * its overview, its assessment, its technical question, and its applicants with their count; then,
 * at the bar's end, the page's own controls (`children`: the applicants' search, menus and view
 * switch). Each links to its page: the job's, with the tab in ?tab=, which reads only that tab.
 *
 *   (Overview) (Assessment) (Technical question) (Applicants 12)  [⌕ Ahmed   ]  (≡) (⇄) │ (☰) (▥)
 *   ──────────────────────────────────────────────────────────────────────────────────────
 */
export function JobTabs({
	jobId,
	count,
	current,
	children,
}: {
	/** The job whose tabs these are. */
	jobId: JobId;
	/** How many applied, beside the applicants' tab. */
	count: number;
	/** The tab shown. */
	current: JobTab;
	/** The page's own controls, at the bar's end. */
	children?: ReactNode;
}) {
	const t = useTranslations("applicants.tabs");

	return (
		<div className={BAR}>
			<nav aria-label={t("label")} className={TABS}>
				{PUBLISHED_TABS.map((tab) => (
					<Tab key={tab} href={tabHref(jobId, tab)} current={current === tab}>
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

/** A tab's page: the job's, with the tab in ?tab= for any but the overview. */
function tabHref(jobId: JobId, tab: PublishedTab): string {
	if (tab === "overview") return route("rJob", { id: jobId });
	return route("rJob", { id: jobId }, { query: { tab } });
}

/** A tab linking to its page, marked while it is the one shown. */
function Tab({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
	return (
		<Link href={href} aria-current={ariaCurrent(current)} data-track="job-tab" className={TAB}>
			{children}
		</Link>
	);
}

/** How a tab tells assistive technology it is the page shown: "page" for the current one. */
function ariaCurrent(current: boolean): "page" | undefined {
	if (current) return "page";
	return undefined;
}

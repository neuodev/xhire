import { route } from "@xhire/common";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { useAmount } from "@/components/applications/salary";
import { Skeleton } from "@/components/common/skeleton";

/** A published job's tab. */
export type JobTab = "overview" | "assessment" | "question" | "applicants";

/**
 * A published job's tabs: its overview, its assessment and technical question when it has them
 * (`assessment`, `question`), and its applicants with their count.
 */
export function JobTabs({
	jobId,
	count,
	current,
	assessment,
	question,
}: {
	jobId: string;
	count: number;
	current: JobTab;
	assessment: boolean;
	question: boolean;
}) {
	const t = useTranslations("applicants.tabs");
	const amount = useAmount();

	return (
		<nav aria-label={t("label")} className={TABS}>
			<Tab href={route("rJob", { id: jobId })} current={current === "overview"}>
				{t("overview")}
			</Tab>
			<LinkedTab jobId={jobId} tab="assessment" show={assessment} current={current} />
			<LinkedTab jobId={jobId} tab="question" show={question} current={current} />
			<Tab href={route("rApplicants", { id: jobId })} current={current === "applicants"}>
				{t("applicants")}
				<span className="rounded-pill bg-hairline-soft px-2 text-body-sm text-body">
					{amount(count)}
				</span>
			</Tab>
		</nav>
	);
}

/**
 * The tabs while their page loads, drawn as they are: their labels as they will show, the
 * applicants' count, not known yet, as a skeleton.
 */
export function JobTabsSkeleton({ current }: { current: "overview" | "applicants" }) {
	const t = useTranslations("applicants.tabs");
	return (
		<div aria-hidden className={TABS}>
			<span aria-current={current === "overview"} className={TAB}>
				{t("overview")}
			</span>
			<span aria-current={current === "applicants"} className={TAB}>
				{t("applicants")}
				<Skeleton className="h-4 w-6 rounded-pill!" />
			</span>
		</div>
	);
}

/** The row of tabs, the tabs and their skeleton alike. */
const TABS = "mx-auto flex w-full max-w-5xl gap-2 px-8 pt-4";

/**
 * A tab, the current one filled; links, buttons and their skeleton alike. As tall as an app
 * button, its label inset as one's (28px, 10px: Linear's view tabs, DESIGN.md §4).
 */
export const TAB =
	"flex h-7 items-center gap-2 rounded-pill px-2.5 text-button-md text-body hover:bg-hairline-soft hover:text-ink aria-[current=page]:bg-hairline-soft aria-[current=page]:text-ink aria-[current=true]:bg-hairline-soft aria-[current=true]:text-ink aria-selected:bg-hairline-soft aria-selected:text-ink";

/** The tab of what the job links, its assessment or its question, for a job that has it. */
function LinkedTab({
	jobId,
	tab,
	show,
	current,
}: {
	jobId: string;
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

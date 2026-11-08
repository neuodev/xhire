"use client";

/**
 * An application's toolbar, in the bar and pills of a job's tabs (common/tabs.ts): its
 * overview and stages, each stage marked by where the applicant stands in it, then the open tab's
 * views at the bar's end.
 */

import { type ApplicationId, type JobId, route } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
	type Address,
	APPLICATION_TABS,
	type ApplicationTab,
	addressQuery,
	readAddress,
	type View,
	viewsOf,
} from "@/components/applicants/application/address";
import { statusOf } from "@/components/applicants/properties";
import { ChipLink } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { StageIcon } from "@/components/common/stage";
import { StatusIcon } from "@/components/common/status";
import { BAR, TAB, TABS } from "@/components/common/tabs";
import { Tooltip } from "@/components/common/tooltip";

/** The address of a part of this application. */
type HrefOf = (tab: ApplicationTab, view: View | null) => string;

/** The application's tabs, and the open tab's views at the bar's end. */
export function ApplicationTabs({
	jobId,
	applicationId,
	address,
	states,
}: {
	jobId: JobId;
	applicationId: ApplicationId;
	address: Address;
	states: StageStates;
}) {
	const t = useTranslations("applicants.application");

	/** A part's address, on this application's page. */
	const hrefOf: HrefOf = (tab, view) =>
		route("rApplicant", { id: jobId, applicationId }, { query: addressQuery(tab, view) });

	return (
		<div className={BAR}>
			<nav aria-label={t("label")} className={TABS}>
				{APPLICATION_TABS.map((tab) => (
					<TabLink
						key={tab}
						tab={tab}
						current={address.tab === tab}
						href={hrefOf(tab, null)}
						states={states}
					/>
				))}
			</nav>
			<Views address={address} hrefOf={hrefOf} />
		</div>
	);
}

/** The name of a tab: its stage's, as the list and the rail call it. */
function useTabName(): (tab: ApplicationTab) => string {
	const t = useTranslations();
	return (tab) => {
		if (tab === "overview") return t("applicants.tabs.overview");
		return t(`billing.stages.${tab}`);
	};
}

/** A tab linking to its part of the application, marked while it is the one shown. */
function TabLink({
	tab,
	current,
	href,
	states,
}: {
	tab: ApplicationTab;
	current: boolean;
	href: string;
	states: StageStates;
}) {
	const name = useTabName();
	const page = current ? "page" : undefined;
	return (
		<Link href={href} aria-current={page} data-track="application-tab" className={TAB}>
			<Mark tab={tab} states={states} />
			{name(tab)}
		</Link>
	);
}

/** Where the applicant stands in a tab's stage, or its icon, faint, with no sign of them in it. */
function Mark({ tab, states }: { tab: ApplicationTab; states: StageStates }) {
	const t = useTranslations();
	if (tab === "overview") return null;
	const state = states[tab];
	if (state === null)
		return (
			<NamedMark name={t("applicants.application.noActivity")}>
				<StageIcon stage={tab} tone="faint" />
			</NamedMark>
		);
	return (
		<NamedMark name={t(`applicants.states.${state}`)}>
			<StatusIcon status={statusOf(state)} />
		</NamedMark>
	);
}

/** A mark named on hover and to screen readers. */
function NamedMark({ name, children }: { name: string; children: ReactNode }) {
	return (
		<Tooltip content={name}>
			<span role="img" aria-label={name} className="flex shrink-0">
				{children}
			</span>
		</Tooltip>
	);
}

/** The open tab's views; nothing for a tab without any. */
function Views({ address, hrefOf }: { address: Address; hrefOf: HrefOf }) {
	const t = useTranslations("applicants.application.views");
	const name = useTabName();
	const views = viewsOf(address.tab);
	if (views.length === 0) return null;
	return (
		<nav aria-label={name(address.tab)} className={cx(TABS, "ms-auto")}>
			{views.map((view) => (
				<ChipLink
					key={view}
					href={hrefOf(address.tab, view)}
					label={t(view)}
					active={address.view === view}
					track="application-view"
				/>
			))}
		</nav>
	);
}

/**
 * The tabs while their page loads, over the panel the address asks for: a route's loading.tsx is
 * not given the query.
 */
export function ApplicationTabsSkeleton({ panels }: { panels: Record<ApplicationTab, ReactNode> }) {
	const t = useTranslations("applicants.application.views");
	const name = useTabName();
	const address = readAddress(Object.fromEntries(useSearchParams()));
	return (
		<>
			<div aria-hidden className={BAR}>
				<span className={TABS}>
					{APPLICATION_TABS.map((tab) => (
						<PillSkeleton key={tab} current={address.tab === tab}>
							<MarkSkeleton tab={tab} />
							{name(tab)}
						</PillSkeleton>
					))}
				</span>
				<span className={cx(TABS, "ms-auto")}>
					{viewsOf(address.tab).map((view) => (
						<PillSkeleton key={view} current={address.view === view}>
							{t(view)}
						</PillSkeleton>
					))}
				</span>
			</div>
			{panels[address.tab]}
		</>
	);
}

/** A tab or view while its page loads. */
function PillSkeleton({ current, children }: { current: boolean; children: ReactNode }) {
	return (
		<span aria-current={current} className={TAB}>
			{children}
		</span>
	);
}

/** A stage's mark while it loads; the overview has none. */
function MarkSkeleton({ tab }: { tab: ApplicationTab }) {
	if (tab === "overview") return null;
	return <Skeleton className="size-3.5 rounded-full" />;
}

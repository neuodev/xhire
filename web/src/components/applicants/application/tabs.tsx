"use client";

/**
 * An application's toolbar, in the bar and pills of a job's tabs (common/tabs.ts): its
 * overview and stages, each stage marked by where the applicant stands in it, then the open tab's
 * views at the bar's end.
 */

import type { ApplicationId, JobId } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
	APPLICATION_TABS,
	type ApplicationTab,
	addressHref,
	addressKey,
	type View,
	viewsOf,
} from "@/components/applicants/application/address";
import { AddressLink, useAddress } from "@/components/applicants/application/open";
import { Skeleton } from "@/components/common/skeleton";
import { StageIcon } from "@/components/common/stage";
import { StatusIcon, statusOf } from "@/components/common/status";
import { BAR, TAB, TABS } from "@/components/common/tabs";
import { Tooltip } from "@/components/common/tooltip";

/** The address of a part of this application. */
type HrefOf = (tab: ApplicationTab, view: View | null) => string;

/** The application's tabs, and the open tab's views at the bar's end. */
export function ApplicationTabs({
	jobId,
	applicationId,
	states,
	readme,
}: {
	jobId: JobId;
	applicationId: ApplicationId;
	states: StageStates;
	/** Whether the submitted repository has a README to open. */
	readme: boolean;
}) {
	const t = useTranslations("applicants.application");
	const address = useAddress();

	/** A part's address, on this application's page. */
	const hrefOf: HrefOf = (tab, view) => addressHref({ id: jobId, applicationId }, tab, view);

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
			<Views hrefOf={hrefOf} readme={readme} />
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
		<AddressLink href={href} aria-current={page} data-track="application-tab" className={TAB}>
			<Mark tab={tab} states={states} />
			{name(tab)}
		</AddressLink>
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
export function NamedMark({ name, children }: { name: string; children: ReactNode }) {
	return (
		<Tooltip content={name}>
			<span role="img" aria-label={name} className="flex shrink-0">
				{children}
			</span>
		</Tooltip>
	);
}

/** The open tab's views, the README's only with one; nothing for a tab without any. */
function Views({ hrefOf, readme }: { hrefOf: HrefOf; readme: boolean }) {
	const name = useTabName();
	const address = useAddress();
	const views = viewsOf(address.tab).filter((view) => view !== "readme" || readme);
	if (views.length === 0) return null;
	return (
		<nav aria-label={name(address.tab)} className={cx(TABS, "ms-auto")}>
			{views.map((view) => (
				<ViewLink key={view} view={view} href={hrefOf(address.tab, view)} />
			))}
		</nav>
	);
}

/** A view linking to its part of the application, marked while it is the one shown. */
function ViewLink({ view, href }: { view: View; href: string }) {
	const t = useTranslations("applicants.application.views");
	const address = useAddress();
	const page = address.view === view ? "page" : undefined;
	return (
		<AddressLink href={href} aria-current={page} data-track="application-view" className={TAB}>
			{t(view)}
		</AddressLink>
	);
}

/**
 * The tabs while their page loads, over the panel the address asks for: a route's loading.tsx is
 * not given the query.
 */
export function ApplicationTabsSkeleton({
	panels,
}: {
	/** Each part's skeleton, by addressKey. */
	panels: Readonly<Record<string, ReactNode>>;
}) {
	const t = useTranslations("applicants.application.views");
	const name = useTabName();
	const address = useAddress();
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
			{panels[addressKey(address)]}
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

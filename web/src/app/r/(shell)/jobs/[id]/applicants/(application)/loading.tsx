import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ADDRESSES, type Address, addressKey } from "@/components/applicants/application/address";
import { ApplicationAnalysisSkeleton } from "@/components/applicants/application/analysis";
import { ApplicationAssessmentSkeleton } from "@/components/applicants/application/assessment";
import { ApplicationOverviewSkeleton } from "@/components/applicants/application/overview";
import { ApplicationPagerSkeleton } from "@/components/applicants/application/pager";
import { ApplicationScreeningSkeleton } from "@/components/applicants/application/screening";
import { ApplicationTabsSkeleton } from "@/components/applicants/application/tabs";
import { Document, type LoadingProperty, PropertiesSkeleton } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** The properties' labels the rail shows first, by their names in applicants.fields. */
const PROPERTIES = ["location", "experience", "salary", "applied"] as const;

/**
 * An application's page while it loads, drawn as the page is (page.tsx): the navbar with its crumbs
 * (Jobs, the job, Applicants, then the applicant; the job and the applicant not known yet) and the
 * pager, the tabs, and the open tab's panel. Screen readers hear that it is loading. Next remounts
 * this boundary whenever the segment directly under it changes, so (applicant) gives it one that
 * never does: it shows on arriving from the list, while moving between applicants keeps the page on
 * screen until the next is ready.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton
				crumbs={[
					{ label: t("sidebar.jobs") },
					null,
					{ label: t("applicants.tabs.applicants") },
					null,
				]}
			>
				<ApplicationPagerSkeleton />
			</NavbarSkeleton>
			<ApplicationTabsSkeleton
				panels={Object.fromEntries(
					ADDRESSES.map((address) => [addressKey(address), skeletonOf(address)]),
				)}
			/>
		</>
	);
}

/** A part while it loads, in its own shape. */
function skeletonOf(address: Address): ReactNode {
	if (address.tab === "overview") return <OverviewSkeleton />;
	if (address.tab === "analysis") return <ApplicationAnalysisSkeleton />;
	if (address.tab === "screening") return <ApplicationScreeningSkeleton />;
	if (address.tab === "assessment") return <ApplicationAssessmentSkeleton view={address.view} />;
	return <StageSkeleton />;
}

/**
 * The overview while it loads: the photo and name, the timeline, and the rail's cards as
 * applicants/profile.tsx lays them out: "Properties"; how to reach them; their CV (their GitHub, LinkedIn and portfolio,
 * each shown only when they gave it, are left out); their skills, as chips.
 */
function OverviewSkeleton() {
	const t = useTranslations();
	const cards: LoadingProperty[][] = [
		[t("applicants.fields.email"), t("applicants.fields.phone")],
		[{ label: t("applicants.cv"), value: "button" }],
		[{ label: t("applicants.fields.skills"), value: "chips" }],
	];
	return (
		<Document
			properties={
				<PropertiesSkeleton
					labels={PROPERTIES.map((name) => t(`applicants.fields.${name}`))}
					cards={cards}
				/>
			}
		>
			<Status />
			<TitleSkeleton />
			<ApplicationOverviewSkeleton />
		</Document>
	);
}

/** A stage's tab while it loads. */
function StageSkeleton() {
	return (
		<Document>
			<Status />
		</Document>
	);
}

/** What screen readers hear while the page loads. */
function Status() {
	const t = useTranslations("applicants");
	return (
		<span role="status" className="sr-only">
			{t("loadingOne")}
		</span>
	);
}

/** The photo and the name, as tall as the title they will be. */
function TitleSkeleton() {
	return (
		<div aria-hidden className="flex items-center gap-3">
			<Skeleton className="size-8 rounded-full" />
			<Skeleton className="h-7 w-48" />
		</div>
	);
}

/**
 * A part of an application while it loads, in its own shape: the open tab's boundary on its page
 * shows it for the part the address asks for, and the page's loading.tsx for every part, the one
 * the address asks for picked in the browser (ApplicationTabsSkeleton), as a route's loading.tsx is
 * not given the query.
 */

import { useTranslations } from "next-intl";

import type { Address } from "@/components/applicants/application/address";
import { ApplicationAnalysisSkeleton } from "@/components/applicants/application/analysis";
import { ApplicationAssessmentSkeleton } from "@/components/applicants/application/assessment";
import { ApplicationOverviewSkeleton } from "@/components/applicants/application/overview";
import { ApplicationScreeningSkeleton } from "@/components/applicants/application/screening";
import { ApplicationTechnicalSkeleton } from "@/components/applicants/application/technical";
import { Document, type LoadingProperty, PropertiesSkeleton } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";

/** The properties' labels the rail shows first, by their names in applicants.fields. */
const PROPERTIES = ["location", "experience", "salary", "applied"] as const;

/** The part at `address` while it loads, in its own shape. */
export function ApplicationPartSkeleton({ address }: { address: Address }) {
	if (address.tab === "overview") return <OverviewSkeleton />;
	if (address.tab === "analysis") return <ApplicationAnalysisSkeleton />;
	if (address.tab === "screening") return <ApplicationScreeningSkeleton />;
	if (address.tab === "assessment") return <ApplicationAssessmentSkeleton view={address.view} />;
	return <ApplicationTechnicalSkeleton />;
}

/**
 * The overview while it loads: the photo and name, the timeline, and the rail's cards as
 * applicants/profile.tsx lays them out: "Properties"; how to reach them; their CV (their GitHub,
 * LinkedIn and portfolio, each shown only when they gave it, are left out); their skills, as chips.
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

/** What screen readers hear while the overview loads. */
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

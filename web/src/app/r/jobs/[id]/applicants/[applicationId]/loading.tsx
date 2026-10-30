import { useTranslations } from "next-intl";

import { Document, PropertiesSkeleton } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** The properties' labels the rail shows first, by their names in applicants.fields. */
const PROPERTIES = ["location", "experience", "salary", "applied"] as const;

/**
 * An applicant's page while it loads, drawn as the page is (page.tsx): the navbar with its crumbs
 * (Jobs, then the job and the applicant, not known yet), the photo and name, and the rail's first
 * card with its labels. Screen readers hear that it is loading.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null, null]} />
			<Document
				properties={
					<PropertiesSkeleton labels={PROPERTIES.map((name) => t(`applicants.fields.${name}`))} />
				}
			>
				<span role="status" className="sr-only">
					{t("applicants.loadingOne")}
				</span>
				<TitleSkeleton />
			</Document>
		</>
	);
}

/** The photo and the name, as tall as the title they will be. */
function TitleSkeleton() {
	return (
		<div aria-hidden className="flex items-center gap-3">
			<Skeleton className="size-8 rounded-full!" />
			<Skeleton className="h-7 w-48" />
		</div>
	);
}

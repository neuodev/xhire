import { useTranslations } from "next-intl";

import { TimelineSkeleton } from "@/components/applications/timeline";
import { Document, type LoadingProperty, PropertiesSkeleton } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * One application while it loads, in its page's shape: the navbar (the applications, then the
 * job's title, not known yet, and the way to the job), the document (the job's title, then where
 * the application stands, its stages as TimelineSkeleton), and its properties' labels beside it,
 * as the page lists them. Screen readers hear that it is loading.
 */
export default function Loading() {
	const t = useTranslations();
	/** The properties' labels, as the page lists them, its CV a button. */
	const properties: LoadingProperty[] = [
		t("application.properties.status"),
		t("job.form.seniority"),
		t("job.form.employmentType"),
		t("job.form.workplace"),
		t("application.properties.salary"),
		t("application.properties.applied"),
		{ label: t("application.properties.cv"), value: "button" },
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("applications.title") }, null]}>
				<Skeleton className="h-6 w-24 rounded-pill" />
			</NavbarSkeleton>
			<Document properties={<PropertiesSkeleton labels={properties} />}>
				<span role="status" className="sr-only">
					{t("loading.page")}
				</span>
				<Skeleton className="h-8 w-2/3" />
				<section className="flex flex-col gap-4">
					<h2 className="text-section text-ink">{t("application.where")}</h2>
					<TimelineSkeleton />
				</section>
			</Document>
		</>
	);
}

import { useTranslations } from "next-intl";

import { DocumentSkeleton } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * One application while it loads, in its page's shape: the navbar (the applications, then the
 * job's title, not known yet, and the way to the job), the document, and its properties' labels
 * beside it, as the page lists them.
 */
export default function Loading() {
	const t = useTranslations();
	const properties = [
		t("application.properties.status"),
		t("job.form.seniority"),
		t("job.form.employmentType"),
		t("job.form.workplace"),
		t("application.properties.salary"),
		t("application.properties.applied"),
		t("application.properties.cv"),
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("applications.title") }, null]}>
				<Skeleton className="h-7 w-24 rounded-pill" />
			</NavbarSkeleton>
			<DocumentSkeleton properties={properties} />
		</>
	);
}

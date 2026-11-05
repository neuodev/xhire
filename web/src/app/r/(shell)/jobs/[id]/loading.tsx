import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import {
	JobAssessmentSkeleton,
	JobQuestionSkeleton,
	JobSkeleton,
} from "@/components/jobs/skeleton";
import { PublishedTabsSkeleton } from "@/components/jobs/tabs";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job while it loads, as a published one's page is: the navbar (Jobs, then the job's title, not
 * known yet, and the button closing it), its tabs, then the open tab's document. Draft or
 * published is not known until it is read, so it is drawn published, as most jobs opened from
 * the list are.
 */
export default function Loading() {
	const t = useTranslations("sidebar");
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("jobs") }, null]}>
				<Skeleton className="h-7 w-24 rounded-pill" />
			</NavbarSkeleton>
			<PublishedTabsSkeleton
				panels={{
					overview: <JobSkeleton kind="published" />,
					assessment: <JobAssessmentSkeleton />,
					question: <JobQuestionSkeleton />,
				}}
			/>
		</>
	);
}

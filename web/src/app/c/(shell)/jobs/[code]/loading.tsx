import { useTranslations } from "next-intl";

import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/**
 * A job while it loads on the candidate's side: the navbar (the open jobs, then the job's title,
 * not known yet), then the job's title and parts as cards, then the way to apply.
 */
export default function Loading() {
	const t = useTranslations("openings");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }, null]}>
			<CardSkeleton lines={2} />
			<CardSkeleton lines={4} />
			<CardSkeleton lines={2} />
		</PageSkeleton>
	);
}

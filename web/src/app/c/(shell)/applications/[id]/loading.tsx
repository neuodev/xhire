import { useTranslations } from "next-intl";

import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/**
 * One application while it loads, in its narrow column: the navbar (the applications, then the
 * job's title, not known yet), the job, then where it stands.
 */
export default function Loading() {
	const t = useTranslations("applications");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }, null]} width="narrow">
			<CardSkeleton lines={4} />
		</PageSkeleton>
	);
}

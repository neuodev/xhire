import { useTranslations } from "next-intl";

import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The recruiter's jobs while they load: the title, then the list's rows. */
export default function Loading() {
	const t = useTranslations("dashboard");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }]}>
			<RowsSkeleton />
		</PageSkeleton>
	);
}

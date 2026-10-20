import { useTranslations } from "next-intl";

import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The candidate's applications while they load: the title, then the list's rows. */
export default function Loading() {
	const t = useTranslations("applications");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }]}>
			<RowsSkeleton rows={3} />
		</PageSkeleton>
	);
}

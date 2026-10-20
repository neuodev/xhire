import { useTranslations } from "next-intl";

import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The agent's page while it loads: its greeting, then the recruiter's latest sessions. */
export default function Loading() {
	const t = useTranslations("agent");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }]} width="narrow">
			<RowsSkeleton rows={4} />
		</PageSkeleton>
	);
}

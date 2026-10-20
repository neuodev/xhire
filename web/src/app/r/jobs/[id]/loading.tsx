import { useTranslations } from "next-intl";

import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/**
 * A job while it loads, draft or published: the navbar (Jobs, then the job's title, not known
 * yet), its title, then its parts as cards (the basics, the description, the skills).
 */
export default function Loading() {
	const t = useTranslations("sidebar");
	return (
		<PageSkeleton crumbs={[{ label: t("jobs") }, null]}>
			<CardSkeleton lines={2} />
			<CardSkeleton lines={4} />
			<CardSkeleton lines={1} />
		</PageSkeleton>
	);
}

import { useTranslations } from "next-intl";

import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/** The candidate's profile while it loads: who they are, their experience and links, their CVs. */
export default function Loading() {
	const t = useTranslations("profile");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }]}>
			<CardSkeleton lines={3} />
			<CardSkeleton lines={3} />
			<CardSkeleton lines={2} />
		</PageSkeleton>
	);
}

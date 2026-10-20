import { useTranslations } from "next-intl";

import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/** The candidate's settings while they load: the title, then the language and theme. */
export default function Loading() {
	const t = useTranslations("settings");
	return (
		<PageSkeleton crumbs={[{ label: t("title") }]}>
			<CardSkeleton lines={2} />
		</PageSkeleton>
	);
}

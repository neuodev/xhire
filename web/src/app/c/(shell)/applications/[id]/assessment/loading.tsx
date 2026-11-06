import { useTranslations } from "next-intl";

import { DocumentSkeleton } from "@/components/common/document";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * An application's assessment while it loads: the navbar (the applications, the job's title, not
 * known yet, then the assessment), then its document, with its time beside it.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton
				crumbs={[
					{ label: t("applications.title") },
					null,
					{ label: t("application.stages.assessment.title") },
				]}
			/>
			<DocumentSkeleton properties={[t("assessment.time")]} />
		</>
	);
}

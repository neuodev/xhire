import { useTranslations } from "next-intl";

import { RubricSkeleton } from "@/components/assessments/rubric";
import { DocumentSkeleton, type LoadingProperty } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * An assessment's editor while it loads, in its shape (assessments/curated/editor.tsx): the
 * navbar with its Publish button; its title, brief and rubric; and its properties' cards: where it
 * stands and what it tests under "Properties", then what recruiters filter and weigh it by, its
 * tags as chips. The card of the jobs using it and its source is left out, as a new one has none.
 */
export default function Loading() {
	const t = useTranslations();
	/** The "Properties" card's labels: where it stands, and what it tests. */
	const properties: LoadingProperty[] = [
		t("admin.curated.editor.status"),
		{ label: t("admin.assessments.editor.focus"), value: "text" },
	];
	/** The second card's labels: what recruiters filter and weigh it by, its tags as chips. */
	const choices: LoadingProperty[] = [
		t("assessment.category"),
		t("assessment.level"),
		t("assessment.time"),
		t("admin.assessments.quality"),
		{ label: t("admin.assessments.editor.tags"), value: "chips" },
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("admin.assessments.title") }, null]}>
				<Skeleton className="h-6 w-20 rounded-pill" />
			</NavbarSkeleton>
			<DocumentSkeleton properties={properties} cards={[choices]} sections={<RubricSkeleton />} />
		</>
	);
}

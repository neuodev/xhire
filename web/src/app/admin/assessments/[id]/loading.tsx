import { useTranslations } from "next-intl";

import { DocumentSkeleton } from "@/components/common/document";
import { NavbarSkeleton } from "@/components/navbar";

/** An assessment's editor while it loads: its title, brief and properties in their shape. */
export default function Loading() {
	const t = useTranslations();
	const properties = [
		t("admin.assessments.editor.status"),
		t("assessment.category"),
		t("assessment.level"),
		t("assessment.time"),
		t("admin.assessments.quality"),
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("admin.assessments.title") }, null]} />
			<DocumentSkeleton properties={properties} />
		</>
	);
}

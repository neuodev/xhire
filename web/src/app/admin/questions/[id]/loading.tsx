import { useTranslations } from "next-intl";

import { DocumentSkeleton } from "@/components/common/document";
import { NavbarSkeleton } from "@/components/navbar";

/** A question's editor while it loads: its title, statement and properties in their shape. */
export default function Loading() {
	const t = useTranslations();
	const properties = [
		t("admin.curated.editor.status"),
		t("question.difficulty"),
		t("question.topics"),
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("admin.questions.title") }, null]} />
			<DocumentSkeleton properties={properties} />
		</>
	);
}

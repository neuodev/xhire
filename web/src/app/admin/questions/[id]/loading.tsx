import { useTranslations } from "next-intl";

import { DocumentSkeleton, type LoadingProperty } from "@/components/common/document";
import { Skeleton, TextSkeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A question's editor while it loads, in its shape (questions/curated/editor.tsx): the navbar with
 * its Publish button; its title, statement and solution; and its properties, its topics as chips.
 * The card of the jobs using it and its LeetCode source is left out, as a new one has none.
 */
export default function Loading() {
	const t = useTranslations();
	const properties: LoadingProperty[] = [
		t("admin.curated.editor.status"),
		t("question.difficulty"),
		{ label: t("question.topics"), value: "chips" },
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("admin.questions.title") }, null]}>
				<Skeleton className="h-7 w-20 rounded-pill" />
			</NavbarSkeleton>
			<DocumentSkeleton properties={properties} sections={<SolutionSkeleton />} />
		</>
	);
}

/** The solution under the statement, as the editor draws it: its heading, then its lines. */
function SolutionSkeleton() {
	const t = useTranslations("question");
	return (
		<section className="flex flex-col gap-4 border-t border-hairline pt-8">
			<h2 className="text-heading-md text-ink">{t("solution")}</h2>
			<TextSkeleton />
		</section>
	);
}

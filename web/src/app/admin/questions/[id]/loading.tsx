import { useTranslations } from "next-intl";

import { DocumentSkeleton, type LoadingProperty } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";
import { QuestionSolutionSkeleton } from "@/components/questions/solution";

/**
 * A question's editor while it loads, in its shape (questions/curated/editor.tsx): the navbar with
 * its Publish button; its title, statement and solution; and its properties, its topics as chips.
 * The card of the jobs using it and its LeetCode source is left out, as a new one has none.
 */
export default function Loading() {
	const t = useTranslations();
	/** The properties' labels, known before the question: its status, difficulty and topics. */
	const properties: LoadingProperty[] = [
		t("admin.curated.editor.status"),
		t("question.difficulty"),
		{ label: t("question.topics"), value: "chips" },
	];
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("admin.questions.title") }, null]}>
				<Skeleton className="h-6 w-20 rounded-pill" />
			</NavbarSkeleton>
			<DocumentSkeleton properties={properties} sections={<QuestionSolutionSkeleton />} />
		</>
	);
}

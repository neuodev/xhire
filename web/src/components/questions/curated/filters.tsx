"use client";

import type { CuratedQuestionFilters } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";

import { listHref } from "@/components/questions/curated/address";
import { NarrowBy } from "@/components/questions/library";

/**
 * The difficulty and topic our questions are narrowed to, at the end of the list's bar of chips,
 * from every topic of ours; a change starts again from the first page.
 */
export function QuestionNarrowing({
	filters,
	topics,
}: {
	filters: CuratedQuestionFilters;
	topics: string[];
}) {
	const router = useRouter();
	return (
		<span className="ms-auto flex items-center gap-1">
			<NarrowBy
				filters={filters}
				topics={topics}
				onChange={(narrowed) => router.push(listHref({ ...narrowed, page: 1 }))}
			/>
		</span>
	);
}

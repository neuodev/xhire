"use client";

import type { CuratedFilters } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { CategorySchema, LevelSchema, listHref } from "@/components/assessments/curated/address";
import { NarrowBy } from "@/components/assessments/library";

/** The category and level the list is narrowed to, at the end of its bar of chips. */
export function AssessmentNarrowing({ filters }: { filters: CuratedFilters }) {
	const router = useRouter();
	return (
		<span className="ms-auto flex items-center gap-1">
			<NarrowBy
				size="sm"
				value={{ category: filters.category, level: filters.difficulty }}
				onChange={({ category, level }) =>
					router.push(
						listHref({
							...filters,
							category: CategorySchema.parse(category),
							difficulty: LevelSchema.parse(level),
						}),
					)
				}
			/>
		</span>
	);
}

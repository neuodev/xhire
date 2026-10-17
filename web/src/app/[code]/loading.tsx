import { CardSkeleton, ColumnSkeleton } from "@/components/common/skeletons";

/**
 * A job's public page while it loads: the job's title and parts as cards, then the way to apply.
 * No navbar: the page has one only for a signed-in candidate.
 */
export default function Loading() {
	return (
		<ColumnSkeleton>
			<CardSkeleton lines={2} />
			<CardSkeleton lines={4} />
			<CardSkeleton lines={2} />
		</ColumnSkeleton>
	);
}

import { CardSkeleton, ColumnSkeleton } from "@/components/common/skeletons";

/**
 * A job's public page while it loads: the job's title and parts as cards, then the way to apply.
 * No navbar: a signed-in candidate reads the job on their side instead (/c/jobs/<code>).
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

import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/**
 * A job while it loads on the candidate's side: the navbar, then the job's title and parts as
 * cards, then the way to apply.
 */
export default function Loading() {
	return (
		<PageSkeleton>
			<CardSkeleton lines={2} />
			<CardSkeleton lines={4} />
			<CardSkeleton lines={2} />
		</PageSkeleton>
	);
}

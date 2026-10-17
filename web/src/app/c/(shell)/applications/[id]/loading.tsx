import { CardSkeleton, PageSkeleton } from "@/components/common/skeletons";

/** One application while it loads, in its narrow column: the job, then where it stands. */
export default function Loading() {
	return (
		<PageSkeleton width="narrow">
			<CardSkeleton lines={4} />
		</PageSkeleton>
	);
}

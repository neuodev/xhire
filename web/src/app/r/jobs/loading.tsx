import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The recruiter's jobs while they load: the title, then the list's rows. */
export default function Loading() {
	return (
		<PageSkeleton>
			<RowsSkeleton />
		</PageSkeleton>
	);
}

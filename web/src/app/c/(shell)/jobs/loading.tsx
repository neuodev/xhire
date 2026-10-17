import { Skeleton } from "@/components/common/skeleton";
import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The open jobs while they load: the title, the filters' bar, then the list's rows. */
export default function Loading() {
	return (
		<PageSkeleton>
			<Skeleton className="h-9 w-full" />
			<RowsSkeleton />
		</PageSkeleton>
	);
}

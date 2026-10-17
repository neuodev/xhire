import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The candidate's applications while they load: the title, then the list's rows. */
export default function Loading() {
	return (
		<PageSkeleton>
			<RowsSkeleton rows={3} />
		</PageSkeleton>
	);
}

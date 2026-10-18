import { PageSkeleton, RowsSkeleton } from "@/components/common/skeletons";

/** The agent's page while it loads: its greeting, then the recruiter's latest sessions. */
export default function Loading() {
	return (
		<PageSkeleton width="narrow">
			<RowsSkeleton rows={4} />
		</PageSkeleton>
	);
}

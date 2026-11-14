import { Skeleton } from "@/components/common/skeleton";
import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job's short link while it loads, on its way to the candidate's side for nearly everyone who
 * opens it: its navbar (the job's title, not known yet, and its step's button), then the published
 * job's document.
 */
export default function Loading() {
	return (
		<>
			<NavbarSkeleton crumbs={[null]}>
				<Skeleton className="h-6 w-40 rounded-pill" />
			</NavbarSkeleton>
			<JobSkeleton kind="published" />
		</>
	);
}

import { Skeleton } from "@/components/common/skeleton";
import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job's public page while it loads: its navbar (the job's title, not known yet, and the button
 * a signed-out visitor creates their account with, as most who open the link are), then the
 * published job's document.
 */
export default function Loading() {
	return (
		<>
			<NavbarSkeleton crumbs={[null]}>
				<Skeleton className="h-7 w-40 rounded-pill" />
			</NavbarSkeleton>
			<JobSkeleton kind="published" />
		</>
	);
}

import { JobSkeleton } from "@/components/jobs/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A job's public page while it loads: its navbar, the job's title not known yet, then the job's
 * document.
 */
export default function Loading() {
	return (
		<>
			<NavbarSkeleton crumbs={[null]} />
			<JobSkeleton />
		</>
	);
}

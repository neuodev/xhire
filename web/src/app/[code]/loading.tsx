import { JobSkeleton } from "@/components/jobs/skeleton";

/**
 * A job's public page while it loads: the job's document. No navbar: a signed-in candidate reads
 * the job on their side instead (/c/jobs/<code>).
 */
export default function Loading() {
	return <JobSkeleton />;
}

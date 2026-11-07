import type { ReactNode } from "react";

import { CandidateCommands } from "@/components/dev/candidate";
import { Inspector } from "@/components/dev/inspector";
import { requireParams } from "@/server/params";

/**
 * The candidate's pages of one application outside the shell (its interviews' calls), with the
 * development inspector and the palette's commands on the application on each
 * (dev/candidate.tsx), as the application's own pages have them ((shell)/applications/[id]/layout.tsx).
 * An id that names no application is not found; the inspector and each command check it is theirs
 * as they act on it.
 */
export default async function ApplicationLayout({
	children,
	params,
}: {
	children: ReactNode;
	params: Promise<{ id: string }>;
}) {
	const application = await requireParams("cApplication", params);
	return (
		<>
			{children}
			<Inspector target={{ side: "candidate", applicationId: application.id }} />
			<CandidateCommands applicationId={application.id} />
		</>
	);
}

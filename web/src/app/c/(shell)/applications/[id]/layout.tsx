import type { ReactNode } from "react";

import { Inspector } from "@/components/dev/inspector";

/**
 * The candidate's pages of one application inside the shell (the application's page), with the
 * development inspector on each, as the call pages have it (applications/[id]/layout.tsx). The
 * inspector checks the application is theirs as it reads it.
 */
export default async function ApplicationLayout({
	children,
	params,
}: {
	children: ReactNode;
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	return (
		<>
			{children}
			<Inspector target={{ side: "candidate", applicationId: id }} />
		</>
	);
}

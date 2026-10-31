import type { ReactNode } from "react";

import { Inspector } from "@/components/dev/inspector";

/**
 * The candidate's pages of one application outside the shell (its interviews' calls), with the
 * development inspector on each, as the application's own page has it
 * ((shell)/applications/[id]/layout.tsx). The inspector checks the application is theirs as it
 * reads it.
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

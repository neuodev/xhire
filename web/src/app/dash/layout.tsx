import type { ReactNode } from "react";

import { requireRecruiter } from "@/auth/recruiter";
import { Commands } from "@/components/dev/commands";
import { Preferences } from "@/components/dev/preferences";
import { Sidebar } from "@/components/sidebar";

// The dashboard: the sidebar at the start of the line, the page filling the rest. Each page
// scrolls on its own, so the sidebar stays put.
export default async function DashboardLayout({ children }: { children: ReactNode }) {
	await requireRecruiter();

	return (
		<Commands>
			<Preferences />
			<div className="flex h-dvh">
				<Sidebar />
				<main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
			</div>
		</Commands>
	);
}

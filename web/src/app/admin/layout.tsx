import type { ReactNode } from "react";

import { signOut } from "@/auth/actions";
import { requireManagement } from "@/auth/management";
import { Shell } from "@/components/shell";
import { AdminSidebar } from "@/components/sidebar";
import { readAccount } from "@/server/people";

/**
 * Our own team's side: every company on the platform, beside their sidebar, their account at its
 * foot. Only members of the management organization get in; anyone else gets a 404 (see
 * auth/management.ts). Each page and action checks again, as a layout does not guard what it wraps
 * on its own.
 */
export default async function AdminLayout({
	children,
}: {
	/** The /admin page open beside the sidebar. */
	children: ReactNode;
}) {
	await requireManagement();
	const person = await readAccount();
	return <Shell sidebar={<AdminSidebar account={{ person, signOut }} />}>{children}</Shell>;
}

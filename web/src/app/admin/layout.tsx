import type { ReactNode } from "react";

import { requireManagement } from "@/auth/management";
import { Shell } from "@/components/shell";
import { AdminSidebar } from "@/components/sidebar";

/**
 * Our own team's side: every company on the platform, beside their sidebar. Only members of the
 * management organization get in; anyone else gets a 404 (see auth/management.ts). Each page and
 * action checks again, as a layout does not guard what it wraps on its own.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
	await requireManagement();
	return <Shell sidebar={<AdminSidebar />}>{children}</Shell>;
}

import type { ReactNode } from "react";

import { requireAdmin } from "@/auth/admin";
import { Shell } from "@/components/shell";
import { AdminSidebar } from "@/components/sidebar";

/**
 * Our own team's side: every company on the platform, beside their sidebar. Only members of our
 * admin organization get in; anyone else gets a 404 (see auth/admin.ts). Each page and action
 * checks again, as a layout does not guard what it wraps on its own.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
	await requireAdmin();
	return <Shell sidebar={<AdminSidebar />}>{children}</Shell>;
}

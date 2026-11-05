import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { Navbar } from "@/components/navbar";
import { AddWorkspace } from "@/components/vault/workspace";
import { WorkspaceList, WorkspacesSummary } from "@/components/vault/workspaces";
import { readWorkspaces } from "@/vault/read";

/**
 * The vault's workspaces, under the vault in the sidebar, with the way to declare one in the
 * navbar: the parts of our product a setting can be for, the same in every environment, listed
 * across the page as Linear lists. Read on every visit.
 */
export default async function VaultWorkspacesPage() {
	await requireManagement();
	const t = await getTranslations("admin.vault");
	const { workspaces, people } = await readWorkspaces();

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar
				crumbs={[
					{ label: t("title"), href: route("adminVault") },
					{ label: t("workspaces.title") },
				]}
			>
				<WorkspacesSummary workspaces={workspaces} />
				<AddWorkspace />
			</Navbar>
			<WorkspaceList workspaces={workspaces} people={people} />
		</div>
	);
}

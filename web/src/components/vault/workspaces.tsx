import type { VaultWorkspace } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { ListHeader, ListNone, ListRows } from "@/components/common/list";
import { WorkspaceRow } from "@/components/vault/workspace";
import type { People } from "@/vault/read";

/**
 * The workspaces our admins declared, the same in every environment, in /admin/vault/workspaces,
 * as a Linear list across the page: a group row saying how many there are and what they are for,
 * then one dense row per workspace, by name, each with the way to remove it. A setting is for some
 * of them, or for every one; ./start.sh pulls each env file for its folder's workspace.
 *
 *   3 workspaces   A setting can be for some workspaces only…
 *   ▣  agents                                                          (A)  20 Oct
 *   ▣  engine                                                          (S)  22 Oct
 */
export function WorkspaceList({
	workspaces,
	people,
}: {
	workspaces: VaultWorkspace[];
	people: People;
}) {
	const t = useTranslations("admin.vault");
	return (
		<section className="flex flex-col">
			<ListHeader
				count={t("workspaces.count", { count: workspaces.length })}
				detail={t("workspaces.description")}
			/>
			<Rows workspaces={workspaces} people={people} />
		</section>
	);
}

/** One row per workspace; that there are none yet. */
function Rows({ workspaces, people }: { workspaces: VaultWorkspace[]; people: People }) {
	const t = useTranslations("admin.vault");
	if (workspaces.length === 0) return <ListNone text={t("workspaces.empty")} />;
	return (
		<ListRows>
			{workspaces.map((workspace) => (
				<WorkspaceRow key={workspace.name} workspace={workspace} people={people} />
			))}
		</ListRows>
	);
}

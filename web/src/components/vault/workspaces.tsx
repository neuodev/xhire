import type { VaultWorkspace } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { ListNone, ListRows, ListSummary } from "@/components/common/list";
import { WorkspaceRow } from "@/components/vault/workspace";
import type { PersonByUser } from "@/vault/read";

/**
 * The workspaces our admins declared, the same in every environment, in /admin/vault/workspaces,
 * as a Linear list across the page: one dense row per workspace, by name, each with the way to
 * remove it, how many there are and what they are for being in the navbar (WorkspacesSummary). A
 * setting is for some of them, or for every one; ./start.sh pulls each env file for its folder's
 * workspace.
 *
 *   ▣  agents                                                         (A)  20 Oct
 *   ▣  engine                                                          (S)  22 Oct
 */
export function WorkspaceList({
	workspaces,
	people,
}: {
	workspaces: VaultWorkspace[];
	people: PersonByUser;
}) {
	return (
		<section className="flex flex-col">
			<Rows workspaces={workspaces} people={people} />
		</section>
	);
}

/** How many workspaces there are and what they are for, for the navbar. */
export function WorkspacesSummary({ workspaces }: { workspaces: VaultWorkspace[] }) {
	const t = useTranslations("admin.vault");
	return (
		<ListSummary
			count={t("workspaces.count", { count: workspaces.length })}
			detail={t("workspaces.description")}
		/>
	);
}

/** One row per workspace; that there are none yet. */
function Rows({ workspaces, people }: { workspaces: VaultWorkspace[]; people: PersonByUser }) {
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

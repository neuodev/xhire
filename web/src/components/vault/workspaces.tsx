import type { VaultWorkspace } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Panel } from "@/components/vault/entries";
import { AddWorkspace, WorkspaceChip } from "@/components/vault/workspace";

/**
 * The workspaces our admins declared, the same in every environment: each a pill to remove, and
 * the way to declare another. A setting is for some of them, or for every one; ./start.sh pulls
 * each env file for its folder's workspace.
 */
export function Workspaces({ workspaces }: { workspaces: VaultWorkspace[] }) {
	const t = useTranslations("admin.vault.workspaces");
	return (
		<Panel title={t("title")} description={t("description")} action={<AddWorkspace />}>
			<WorkspaceList workspaces={workspaces} />
		</Panel>
	);
}

function WorkspaceList({ workspaces }: { workspaces: VaultWorkspace[] }) {
	const t = useTranslations("admin.vault.workspaces");
	if (workspaces.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<ul className="flex flex-wrap items-start gap-2">
			{workspaces.map((workspace) => (
				<WorkspaceChip key={workspace.name} workspace={workspace} />
			))}
		</ul>
	);
}

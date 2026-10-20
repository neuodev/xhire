import type { VaultEntry, VaultEnv, VaultWorkspace } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { AddEntry } from "@/components/vault/add";
import { ImportEntries } from "@/components/vault/importer";
import { EntryTable } from "@/components/vault/table";
import type { People } from "@/vault/read";

/**
 * An environment's settings, a searchable table by name (components/vault/table.tsx): each one's
 * kind, the workspaces it is for and its note, its value (a variable's, to read and copy; a
 * secret's last characters only), who changed it last and when, and the actions on it. The ways
 * to import many from an env file, and to add one, head it.
 */
export function Entries({
	env,
	entries,
	workspaces,
	people,
}: {
	env: VaultEnv;
	entries: VaultEntry[];
	/** Every declared workspace, to pick from. */
	workspaces: VaultWorkspace[];
	people: People;
}) {
	const t = useTranslations("admin.vault");
	const action = <EntryActions env={env} entries={entries} workspaces={workspaces} />;
	return (
		<Panel title={t("entries")} action={action}>
			<EntryTable entries={entries} workspaces={workspaces} people={people} />
		</Panel>
	);
}

/** Importing many settings from an env file, and adding one. */
function EntryActions({
	env,
	entries,
	workspaces,
}: {
	env: VaultEnv;
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
}) {
	return (
		<div className="flex shrink-0 items-center gap-2">
			<ImportEntries env={env} entries={entries} workspaces={workspaces} />
			<AddEntry env={env} workspaces={workspaces} />
		</div>
	);
}

/** DESIGN.md's feature-card with a heading, and an action at the heading's end. */
export function Panel({
	title,
	description,
	action,
	children,
}: {
	title: string;
	description?: string;
	action: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<header className="flex items-start justify-between gap-4">
				<div className="flex min-w-0 flex-col gap-1">
					<h2 className="text-heading-md text-ink">{title}</h2>
					<PanelDescription text={description} />
				</div>
				{action}
			</header>
			{children}
		</section>
	);
}

function PanelDescription({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return <p className="text-body-md text-body">{text}</p>;
}

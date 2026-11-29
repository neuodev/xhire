"use client";

import { safe } from "@xhire/common";
import type { VaultEntry, VaultEnv, VaultKind, VaultWorkspace } from "@xhire/db/schemas";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type SubmitEvent, useMemo, useState } from "react";

import { Button } from "@/components/common/button";
import { Modal, ModalActions, ModalNote, ModalProperties } from "@/components/common/modal";
import { type Bulk, MAX_BULK_SETTINGS, readBulk } from "@/components/vault/bulk";
import { EnvEditor } from "@/components/vault/editor";
import { KindChips } from "@/components/vault/kind";
import { WorkspacesProperty } from "@/components/vault/picker";
import { importEntries } from "@/server/vault";

/** How many problems the form lists by line; the rest are counted. */
const PROBLEMS_SHOWN = 5;

/**
 * Imports many settings at once from an env file pasted into a code editor (editor.tsx), for the
 * workspaces picked, or every one, read as it is typed: how many are new and how many replace an
 * entry for exactly those workspaces, and each line's problem. Nothing is sent while a line has
 * one. Each opening starts empty (a new key). Opened from a button in the vault's navbar, at its
 * size (sm, 24px).
 */
export function ImportEntries({
	env,
	entries,
	workspaces,
}: {
	/** The environment the settings are imported into. */
	env: VaultEnv;
	/** Its settings now, to count which the paste replaces. */
	entries: VaultEntry[];
	/** The workspaces the settings can be for. */
	workspaces: VaultWorkspace[];
}) {
	const t = useTranslations("admin.vault");
	/** Whether the dialog is open. */
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the form so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	/** Opens a fresh dialog: opened 2 → 3, a new key, an empty paste. */
	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button variant="secondary" size="sm" track="import-vault-entries" onClick={start}>
				<FileUp className="size-4" aria-hidden />
				{t("import.open")}
			</Button>
			<ImportForm
				key={opened}
				env={env}
				entries={entries}
				workspaces={workspaces}
				open={open}
				onOpenChange={setOpen}
			/>
		</>
	);
}

/**
 * The import in Linear's dialog: what it does; the env file, in its editor; how many settings are
 * new and how many replace one, and each line's problem; then the kind new ones are added as, as
 * chips, and the workspaces they are for, as pills.
 *   (Vault) › (Production) › Import settings
 *   Paste an env file, one KEY=value per line. A name Production already has takes the new value.
 *   ┌ 1  APP_URL=https://xhire.net                                  ┐
 *   New: 1 · Replaced: 0
 *   [⚿ Secret] [◇ Variable]   (agents) (engine) +
 *                                                (Import)
 */
function ImportForm({
	env,
	entries,
	workspaces,
	open,
	onOpenChange,
}: {
	/** The environment the settings are imported into. */
	env: VaultEnv;
	/** Its settings now, to count which the paste replaces. */
	entries: VaultEntry[];
	/** The workspaces the settings can be for. */
	workspaces: VaultWorkspace[];
	/** Whether the dialog is open. */
	open: boolean;
	/** Told the dialog opened or closed: closed once imported, or cancelled. */
	onOpenChange(open: boolean): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	/** The paste, as typed. */
	const [text, setText] = useState("");
	/** The kind new settings are added as. */
	const [kind, setKind] = useState<VaultKind>("secret");
	/** The workspaces they are for; none for every workspace. */
	const [chosen, setChosen] = useState<string[]>([]);
	/** Whether the import is under way. */
	const [busy, setBusy] = useState(false);
	/** Why the last import failed or was refused; null while none has. */
	const [failure, setFailure] = useState<string | null>(null);
	/** The paste, read again only when it changes. */
	const bulk = useMemo(() => readBulk(text), [text]);
	/** The environment's name: "Production". */
	const place = t(`envs.${env}`);

	/** Imports the paste once it is ready; a refusal or failure stays in the dialog. */
	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!ready(bulk)) return;
		setBusy(true);
		const imported = await safe(importEntries({ env, kind, workspaces: chosen, text }));
		setBusy(false);
		if (imported.errored()) return setFailure(t("errors.failed"));
		/** Refused, as names it sets are taken for other workspaces: "APP_URL, REGION". */
		const outcome = imported.unwrap();
		if ("taken" in outcome)
			return setFailure(t("import.taken", { names: outcome.taken.join(", ") }));
		router.refresh();
		onOpenChange(false);
	}

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), place, t("import.title")]}
			onSubmit={submit}
			busy={busy}
			footer={
				<ModalActions
					label={t("import.submit")}
					track="confirm-import-vault-entries"
					busy={busy}
					disabled={!ready(bulk)}
					onCancel={() => onOpenChange(false)}
				/>
			}
		>
			<ModalNote text={t("import.description", { env: place })} />
			<EnvEditor
				label={t("import.settings")}
				placeholder={t("import.placeholder")}
				describe={(problem) => t(`import.problems.${problem}`)}
				onChange={setText}
			/>
			<Summary bulk={bulk} entries={entries} chosen={chosen} />
			<Problems bulk={bulk} />
			<ModalNote text={failure} tone="error" />
			<ModalProperties>
				<KindChips kind={kind} onKind={setKind} />
				<WorkspacesProperty workspaces={workspaces} chosen={chosen} onChosen={setChosen} />
			</ModalProperties>
		</Modal>
	);
}

/**
 * Whether the paste can be sent: it sets something, no more than MAX_BULK_SETTINGS, and no line
 * has a problem.
 */
function ready(
	/** The paste, read. */
	bulk: Bulk,
): boolean {
	const count = bulk.settings.length;
	return bulk.problems.length === 0 && count > 0 && count <= MAX_BULK_SETTINGS;
}

/**
 * Whether the entry is for exactly the import's workspaces, in any order: the same ones, or, for
 * every workspace, none.
 *   ["web"], ["web"] → true;  [], [] → true;  ["engine", "web"], ["web", "engine"] → true
 *   ["engine", "web"], ["web"] → false
 */
function forExactly(
	/** A setting the environment has. */
	entry: VaultEntry,
	/** The import's workspaces; none for every workspace. */
	chosen: readonly string[],
): boolean {
	if (entry.workspaces.length !== chosen.length) return false;
	return chosen.every((name) => entry.workspaces.includes(name));
}

/**
 * How many settings are new and how many replace the entry for exactly the import's workspaces;
 * or, past the limit, that there are too many. Counts are passed as text, so they keep Western
 * digits in Arabic.
 */
function Summary({
	bulk,
	entries,
	chosen,
}: {
	/** The paste, read. */
	bulk: Bulk;
	/** The environment's settings now. */
	entries: VaultEntry[];
	/** The import's workspaces; none for every workspace. */
	chosen: string[];
}) {
	const t = useTranslations("admin.vault.import");
	if (bulk.settings.length === 0) return null;
	if (bulk.settings.length > MAX_BULK_SETTINGS)
		return (
			<p role="alert" className="text-body-sm text-error">
				{t("tooMany", { max: String(MAX_BULK_SETTINGS) })}
			</p>
		);
	/**
	 * Those the paste replaces, as the environment has their name for exactly these workspaces, and
	 * the rest new: 3 settings, APP_URL among the entries → added 2, replaced 1.
	 */
	const names = entries.filter((entry) => forExactly(entry, chosen)).map((entry) => entry.name);
	const replaced = bulk.settings.filter((setting) => names.includes(setting.name)).length;
	const added = bulk.settings.length - replaced;
	return (
		<p className="text-body-sm text-body">
			{t("summary", { added: String(added), replaced: String(replaced) })}
		</p>
	);
}

/** The first lines with a problem, each with what is wrong, then how many more there are. */
function Problems({
	bulk,
}: {
	/** The paste, read. */
	bulk: Bulk;
}) {
	const t = useTranslations("admin.vault.import");
	if (bulk.problems.length === 0) return null;
	/** The first PROBLEMS_SHOWN, and how many more: 8 problems → 5 shown, 3 more. */
	const shown = bulk.problems.slice(0, PROBLEMS_SHOWN);
	const more = bulk.problems.length - shown.length;
	return (
		<ul className="flex flex-col gap-1 text-body-sm text-error">
			{shown.map(({ line, problem }) => (
				<li key={line}>{t("line", { line: String(line), problem: t(`problems.${problem}`) })}</li>
			))}
			<More count={more} />
		</ul>
	);
}

/** How many lines with a problem the list leaves out, as text so its digits stay Western. */
function More({
	count,
}: {
	/** How many it leaves out; none for nothing. */
	count: number;
}) {
	const t = useTranslations("admin.vault.import");
	if (count === 0) return null;
	return <li>{t("more", { count: String(count) })}</li>;
}

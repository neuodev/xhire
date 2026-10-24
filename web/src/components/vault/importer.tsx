"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEntry, VaultEnv, VaultKind, VaultWorkspace } from "@xhire/db/schemas";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useMemo, useState } from "react";

import { Button } from "@/components/common/button";
import { Modal, ModalActions, ModalNote, ModalProperties } from "@/components/common/modal";
import { type Bulk, MAX_BULK_SETTINGS, readBulk } from "@/components/vault/bulk";
import { EnvEditor } from "@/components/vault/editor";
import { KindChips } from "@/components/vault/kind";
import { WorkspaceChips } from "@/components/vault/picker";
import { importEntries } from "@/server/vault";

/** How many problems the form lists by line; the rest are counted. */
const PROBLEMS_SHOWN = 5;

/**
 * Imports many settings at once from an env file pasted into a code editor (editor.tsx), for one
 * workspace or every one, read as it is typed: how many are new and how many replace an entry for
 * exactly that workspace, and each line's problem. Nothing is sent while a line has one. Each
 * opening starts empty (a new key).
 */
export function ImportEntries({
	env,
	entries,
	workspaces,
}: {
	env: VaultEnv;
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
}) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the form so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button variant="secondary" track="import-vault-entries" onClick={start}>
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
 * The import in Linear's wide dialog: what it does; the env file, in its editor; how many
 * settings are new and how many replace one, and each line's problem; then the kind new ones are
 * added as and the workspace they are for, as chips.
 *   [Vault › Production › Import settings]
 *   Paste an env file, one KEY=value per line. A name Production already has takes the new value.
 *   ┌ 1  APP_URL=https://xhire.net                                  ┐
 *   New: 1 · Replaced: 0
 *   [⚿ Secret] [◇ Variable]   [✓ Every workspace] [agents] [engine]
 *   ─────────────────────────────── (Cancel) (Import)
 */
function ImportForm({
	env,
	entries,
	workspaces,
	open,
	onOpenChange,
}: {
	env: VaultEnv;
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
	open: boolean;
	onOpenChange(open: boolean): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [text, setText] = useState("");
	const [kind, setKind] = useState<VaultKind>("secret");
	const [workspace, setWorkspace] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const bulk = useMemo(() => readBulk(text), [text]);
	const place = t(`envs.${env}`);

	/** Imports the paste once it is ready; a refusal or failure stays in the dialog. */
	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!ready(bulk)) return;
		setBusy(true);
		const imported = await safeAsync(() => importEntries({ env, kind, workspace, text }));
		setBusy(false);
		if (imported.errored()) return setFailure(t("errors.failed"));
		const outcome = imported.unwrap();
		if ("taken" in outcome)
			return setFailure(t("import.taken", { names: outcome.taken.join(", ") }));
		router.refresh();
		onOpenChange(false);
	}

	return (
		<Modal
			wide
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
			<Summary bulk={bulk} entries={entries} workspace={workspace} />
			<Problems bulk={bulk} />
			<ModalNote text={failure} tone="error" />
			<ModalProperties>
				<KindChips kind={kind} onKind={setKind} />
				<WorkspaceChips
					workspaces={workspaces}
					chosen={listOf(workspace)}
					onChosen={(chosen) => setWorkspace(onlyOf(chosen))}
					several={false}
				/>
			</ModalProperties>
		</Modal>
	);
}

/**
 * Whether the paste can be sent: it sets something, no more than MAX_BULK_SETTINGS, and no line
 * has a problem.
 */
function ready(bulk: Bulk): boolean {
	const count = bulk.settings.length;
	return bulk.problems.length === 0 && count > 0 && count <= MAX_BULK_SETTINGS;
}

/** The import's workspace as the picker's list: none for every workspace. */
function listOf(workspace: string | null): string[] {
	if (workspace === null) return [];
	return [workspace];
}

/** The picker's one workspace, or null for every workspace. */
function onlyOf(chosen: string[]): string | null {
	const first = chosen.at(0);
	if (first === undefined) return null;
	return first;
}

/**
 * Whether the entry is for exactly the import's workspace: that one alone, or, for every
 * workspace, none.
 *   ["web"], "web" → true;  [], null → true;  ["web", "engine"], "web" → false
 */
function forExactly(entry: VaultEntry, workspace: string | null): boolean {
	if (workspace === null) return entry.workspaces.length === 0;
	return entry.workspaces.length === 1 && entry.workspaces.includes(workspace);
}

/**
 * How many settings are new and how many replace the entry for exactly the import's workspace;
 * or, past the limit, that there are too many. Counts are passed as text, so they keep Western
 * digits in Arabic.
 */
function Summary({
	bulk,
	entries,
	workspace,
}: {
	bulk: Bulk;
	entries: VaultEntry[];
	workspace: string | null;
}) {
	const t = useTranslations("admin.vault.import");
	if (bulk.settings.length === 0) return null;
	if (bulk.settings.length > MAX_BULK_SETTINGS)
		return (
			<p role="alert" className="text-body-sm text-error">
				{t("tooMany", { max: String(MAX_BULK_SETTINGS) })}
			</p>
		);
	const names = entries.filter((entry) => forExactly(entry, workspace)).map((entry) => entry.name);
	const replaced = bulk.settings.filter((setting) => names.includes(setting.name)).length;
	const added = bulk.settings.length - replaced;
	return (
		<p className="text-body-sm text-body">
			{t("summary", { added: String(added), replaced: String(replaced) })}
		</p>
	);
}

/** The first lines with a problem, each with what is wrong, then how many more there are. */
function Problems({ bulk }: { bulk: Bulk }) {
	const t = useTranslations("admin.vault.import");
	if (bulk.problems.length === 0) return null;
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

function More({ count }: { count: number }) {
	const t = useTranslations("admin.vault.import");
	if (count === 0) return null;
	return <li>{t("more", { count: String(count) })}</li>;
}

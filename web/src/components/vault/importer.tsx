"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEnv, VaultKind } from "@xhire/db/schemas";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useMemo, useState } from "react";

import { Button } from "@/components/common/button";
import { type Bulk, MAX_BULK_SETTINGS, readBulk } from "@/components/vault/bulk";
import { EnvEditor } from "@/components/vault/editor";
import { Failure, FormActions } from "@/components/vault/fields";
import { KindSwitch } from "@/components/vault/kind";
import { Modal } from "@/components/vault/modal";
import { importEntries } from "@/server/vault";

/** How many problems the form lists by line; the rest are counted. */
const PROBLEMS_SHOWN = 5;

/**
 * Imports many settings at once from an env file pasted into a code editor (editor.tsx), read as
 * it is typed: how many are new and how many replace one the environment has, and each line's
 * problem. Nothing is sent while a line has one. Each opening starts empty (a new key).
 */
export function ImportEntries({ env, names }: { env: VaultEnv; names: string[] }) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(false);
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
			<Modal
				wide
				open={open}
				onOpenChange={setOpen}
				title={t("import.title")}
				description={t("import.description", { env: t(`envs.${env}`) })}
			>
				<ImportForm key={opened} env={env} names={names} onDone={() => setOpen(false)} />
			</Modal>
		</>
	);
}

function ImportForm({ env, names, onDone }: { env: VaultEnv; names: string[]; onDone(): void }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [text, setText] = useState("");
	const [kind, setKind] = useState<VaultKind>("secret");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const bulk = useMemo(() => readBulk(text), [text]);
	const failure = failed ? t("errors.failed") : null;

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!ready(bulk)) return;
		setBusy(true);
		const imported = await safeAsync(() => importEntries({ env, kind, text }));
		setBusy(false);
		setFailed(imported.errored());
		if (imported.errored()) return;
		router.refresh();
		onDone();
	}

	return (
		<form onSubmit={submit} noValidate className="flex flex-col gap-4">
			<KindSwitch
				name="vault-import-kind"
				kind={kind}
				onKind={setKind}
				hint={t("import.kindHint")}
			/>
			<div className="flex flex-col gap-1.5">
				<span className="text-label-sm text-ink">{t("import.settings")}</span>
				<EnvEditor
					label={t("import.settings")}
					placeholder={t("import.placeholder")}
					describe={(problem) => t(`import.problems.${problem}`)}
					onChange={setText}
				/>
			</div>
			<Summary bulk={bulk} names={names} />
			<Problems bulk={bulk} />
			<Failure message={failure} />
			<FormActions
				label={t("import.submit")}
				track="confirm-import-vault-entries"
				busy={busy || !ready(bulk)}
				onCancel={onDone}
			/>
		</form>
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

/**
 * How many settings are new and how many replace one the environment has; or, past the limit,
 * that there are too many. Counts are passed as text, so they keep Western digits in Arabic.
 */
function Summary({ bulk, names }: { bulk: Bulk; names: string[] }) {
	const t = useTranslations("admin.vault.import");
	if (bulk.settings.length === 0) return null;
	if (bulk.settings.length > MAX_BULK_SETTINGS)
		return (
			<p role="alert" className="text-body-sm text-error">
				{t("tooMany", { max: String(MAX_BULK_SETTINGS) })}
			</p>
		);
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

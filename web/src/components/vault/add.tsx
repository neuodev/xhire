"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEnv, VaultWorkspace } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { KindSwitch } from "@/components/vault/kind";
import { Modal } from "@/components/vault/modal";
import { WorkspacePicker } from "@/components/vault/picker";
import { EntryFormSchema, NEW_ENTRY } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { addEntry } from "@/server/vault";

/**
 * Adds a setting to the environment: its kind first, as it decides how the value is entered and
 * shown, then its name, value, the workspaces it is for (none, every one) and an optional note.
 * Each opening starts a fresh form (a new key), so a value typed and cancelled is gone.
 */
export function AddEntry({ env, workspaces }: { env: VaultEnv; workspaces: VaultWorkspace[] }) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(false);
	const [opened, setOpened] = useState(0);

	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button track="add-vault-entry" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("add")}
			</Button>
			<Modal open={open} onOpenChange={setOpen} title={t("form.addTitle")}>
				<AddForm key={opened} env={env} workspaces={workspaces} onDone={() => setOpen(false)} />
			</Modal>
		</>
	);
}

function AddForm({
	env,
	workspaces,
	onDone,
}: {
	env: VaultEnv;
	workspaces: VaultWorkspace[];
	onDone(): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	const form = useForm({
		schema: EntryFormSchema,
		defaults: NEW_ENTRY,
		onSubmit: async (values) => {
			setBusy(true);
			const added = await safeAsync(() => addEntry({ env, form: values }));
			setBusy(false);
			if (added.errored()) return setFailure(t("errors.failed"));
			if (added.unwrap() === "taken")
				return setFailure(t("errors.taken", { env: t(`envs.${env}`) }));
			router.refresh();
			onDone();
		},
	});

	// The fields' samples follow the kind, so the name, value and note read as one setting.
	const kind = form.state.kind;

	return (
		<Form onSubmit={form.handleSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			<KindSwitch
				name="vault-kind"
				kind={kind}
				onKind={(chosen) => form.set("kind", chosen)}
				hint={t(`kindHints.${kind}`)}
			/>
			<TextField
				id="vault-name"
				label={t("form.name")}
				code
				value={form.state.name}
				onValue={(value) => form.set("name", value.toUpperCase())}
				placeholder={t(`samples.${kind}.name`)}
				error={message(form.errors.name)}
			/>
			<TextField
				id="vault-value"
				label={t("form.value")}
				code
				type={kind === "secret" ? "password" : "text"}
				value={form.state.value}
				onValue={(value) => form.set("value", value)}
				placeholder={t(`samples.${kind}.value`)}
				error={message(form.errors.value)}
			/>
			<WorkspacePicker
				label={t("workspaces.label")}
				hint={t("workspaces.hint")}
				workspaces={workspaces}
				chosen={form.state.workspaces}
				onChosen={(chosen) => form.set("workspaces", chosen)}
				several
			/>
			<TextField
				id="vault-note"
				label={t("form.note")}
				value={form.state.note}
				onValue={(value) => form.set("note", value)}
				placeholder={t(`samples.${kind}.note`)}
				error={message(form.errors.note)}
			/>
			<Failure message={failure} />
			<FormActions label={t("form.save")} track="save-vault-entry" busy={busy} onCancel={onDone} />
		</Form>
	);
}

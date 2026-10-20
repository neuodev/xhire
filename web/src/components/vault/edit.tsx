"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEntry, VaultWorkspace } from "@xhire/db/schemas";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Tooltip } from "@/components/common/tooltip";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { WorkspacePicker } from "@/components/vault/picker";
import { type ChangeForm, ChangeFormSchema } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { changeEntry } from "@/server/vault";

/**
 * Changes a setting's value, the workspaces it is for, its note, or any of them. A secret's value
 * field starts empty, as the secret is never sent here, and left empty keeps the saved one; a
 * variable's starts with its value, and whatever it holds is saved, empty too. Each opening starts
 * from the setting as it is now.
 */
export function EditEntry({
	entry,
	workspaces,
}: {
	entry: VaultEntry;
	workspaces: VaultWorkspace[];
}) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(false);
	const [opened, setOpened] = useState(0);
	const label = t("edit", { name: entry.name });

	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Tooltip content={label}>
				<Button
					variant="ghost"
					size="icon"
					track="edit-vault-entry"
					aria-label={label}
					onClick={start}
				>
					<Pencil className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<Modal open={open} onOpenChange={setOpen} title={label}>
				<EditForm
					key={opened}
					entry={entry}
					workspaces={workspaces}
					onDone={() => setOpen(false)}
				/>
			</Modal>
		</>
	);
}

function EditForm({
	entry,
	workspaces,
	onDone,
}: {
	entry: VaultEntry;
	workspaces: VaultWorkspace[];
	onDone(): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const secret = entry.kind === "secret";

	const form = useForm({
		schema: ChangeFormSchema,
		defaults: defaultsOf(entry),
		onSubmit: async (values) => {
			setBusy(true);
			const change = { ...values, value: sentValue(entry, values.value) };
			const changed = await safeAsync(() => changeEntry({ id: entry.id, form: change }));
			setBusy(false);
			if (changed.errored()) return setFailure(t("errors.failed"));
			const outcome = changed.unwrap();
			if (outcome === "missing") return setFailure(t("errors.missing"));
			if (outcome === "taken")
				return setFailure(t("errors.taken", { env: t(`envs.${entry.env}`) }));
			router.refresh();
			onDone();
		},
	});

	return (
		<Form onSubmit={form.handleSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			<TextField
				id="vault-value"
				label={t("form.value")}
				code
				type={secret ? "password" : "text"}
				value={form.state.value}
				onValue={(value) => form.set("value", value)}
				placeholder={t(`samples.${entry.kind}.value`)}
				hint={secret ? t("form.keepValue") : undefined}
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
				placeholder={t(`samples.${entry.kind}.note`)}
				error={message(form.errors.note)}
			/>
			<Failure message={failure} />
			<FormActions
				label={t("form.save")}
				track="change-vault-entry"
				busy={busy}
				onCancel={onDone}
			/>
		</Form>
	);
}

/**
 * The value the form sends: a variable's field as it is, emptied too; a secret's, or null to keep
 * the saved one when the field is left empty, as it starts.
 *   variable, ""      → ""        (now empty)
 *   secret, ""        → null      (kept)
 *   secret, "sk-new"  → "sk-new"
 */
function sentValue(entry: VaultEntry, value: string): string | null {
	if (entry.kind === "secret" && value === "") return null;
	return value;
}

/** The form as it opens: a variable's value, a secret's never; its workspaces; its note, or none. */
function defaultsOf(entry: VaultEntry): ChangeForm {
	const note = entry.note === null ? "" : entry.note;
	const { workspaces } = entry;
	if (entry.value === null) return { value: "", workspaces, note };
	return { value: entry.value, workspaces, note };
}

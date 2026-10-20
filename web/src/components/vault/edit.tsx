"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { type ChangeForm, ChangeFormSchema } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { changeEntry } from "@/server/vault";

/**
 * Changes a setting's value, its note, or both. A secret's value field starts empty, as the
 * secret is never sent here, and left empty keeps the saved one; a variable's starts with its
 * value. Each opening starts from the setting as it is now.
 */
export function EditEntry({ entry }: { entry: VaultEntry }) {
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
			<Button
				variant="ghost"
				size="icon"
				track="edit-vault-entry"
				aria-label={label}
				title={label}
				onClick={start}
			>
				<Pencil className="size-4" aria-hidden />
			</Button>
			<Modal open={open} onOpenChange={setOpen} title={label}>
				<EditForm key={opened} entry={entry} onDone={() => setOpen(false)} />
			</Modal>
		</>
	);
}

function EditForm({ entry, onDone }: { entry: VaultEntry; onDone(): void }) {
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
			const changed = await safeAsync(() =>
				changeEntry({ env: entry.env, name: entry.name, form: values }),
			);
			setBusy(false);
			if (changed.errored()) return setFailure(t("errors.failed"));
			if (changed.unwrap() === "missing") return setFailure(t("errors.missing"));
			router.refresh();
			onDone();
		},
	});

	return (
		<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-4">
			<TextField
				id="vault-value"
				label={t("form.value")}
				code
				type={secret ? "password" : "text"}
				value={form.state.value}
				onValue={(value) => form.set("value", value)}
				placeholder={t(`samples.${entry.kind}.value`)}
				hint={t("form.keepValue")}
				error={message(form.errors.value)}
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
		</form>
	);
}

/** The form as it opens: a variable's value, a secret's never; the note, or nothing. */
function defaultsOf(entry: VaultEntry): ChangeForm {
	const note = entry.note === null ? "" : entry.note;
	if (entry.value === null) return { value: "", note };
	return { value: entry.value, note };
}

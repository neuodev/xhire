"use client";

import { safeAsync } from "@xhire/common";
import { VAULT_KINDS, type VaultEnv } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Select } from "@/components/common/select";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { KIND_ICONS } from "@/components/vault/kinds";
import { Modal } from "@/components/vault/modal";
import { EntryFormSchema, NEW_ENTRY } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { addEntry } from "@/server/vault";

type Form = ReturnType<typeof useForm<typeof EntryFormSchema>>;

/**
 * Adds a setting to the environment: its name, kind, value and an optional note. Each opening
 * starts a fresh form (a new key), so a value typed and cancelled is gone.
 */
export function AddEntry({ env }: { env: VaultEnv }) {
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
				<AddForm key={opened} env={env} onDone={() => setOpen(false)} />
			</Modal>
		</>
	);
}

function AddForm({ env, onDone }: { env: VaultEnv; onDone(): void }) {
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

	return (
		<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-4">
			<TextField
				id="vault-name"
				label={t("form.name")}
				code
				value={form.state.name}
				onValue={(value) => form.set("name", value.toUpperCase())}
				placeholder={t("form.namePlaceholder")}
				error={message(form.errors.name)}
			/>
			<KindField form={form} />
			<TextField
				id="vault-value"
				label={t("form.value")}
				code
				type={form.state.kind === "secret" ? "password" : "text"}
				value={form.state.value}
				onValue={(value) => form.set("value", value)}
				placeholder={t("form.valuePlaceholder")}
				error={message(form.errors.value)}
			/>
			<TextField
				id="vault-note"
				label={t("form.note")}
				value={form.state.note}
				onValue={(value) => form.set("note", value)}
				placeholder={t("form.notePlaceholder")}
				error={message(form.errors.note)}
			/>
			<Failure message={failure} />
			<FormActions label={t("form.save")} track="save-vault-entry" busy={busy} onCancel={onDone} />
		</form>
	);
}

/** Secret or variable: a secret is never shown once saved, a variable is. */
function KindField({ form }: { form: Form }) {
	const t = useTranslations("admin.vault");
	const options = VAULT_KINDS.map((kind) => ({
		value: kind,
		label: t(`kinds.${kind}`),
		icon: KIND_ICONS[kind],
	}));
	return (
		<Field id="vault-kind" label={t("form.kind")}>
			<Select
				id="vault-kind"
				value={form.state.kind}
				options={options}
				onChange={(value) => {
					const kind = VAULT_KINDS.find((each) => each === value);
					if (kind !== undefined) form.set("kind", kind);
				}}
			/>
			<p className="text-body-sm text-mute">{t(`kindHints.${form.state.kind}`)}</p>
		</Field>
	);
}

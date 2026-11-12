"use client";

import { safe } from "@xhire/common";
import type { VaultEntry, VaultWorkspace } from "@xhire/db/schemas";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/common/button";
import {
	Modal,
	ModalActions,
	ModalLine,
	ModalNote,
	ModalProperties,
	ModalText,
	ModalTitleInput,
	noteOf,
} from "@/components/common/modal";
import { Tooltip } from "@/components/common/tooltip";
import { useErrorMessage } from "@/components/vault/fields";
import { KIND_ICONS } from "@/components/vault/kinds";
import { WorkspacesProperty } from "@/components/vault/picker";
import {
	type ChangeForm,
	ChangeFormSchema,
	escapeBreaks,
	unescapeBreaks,
} from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { changeEntry } from "@/server/vault";

/**
 * Changes a setting's name, its value, the workspaces it is for, its note, or any of them. A
 * secret's value field starts empty, as the secret is never sent here, and left empty keeps the
 * saved one; a variable's starts with its value, and whatever it holds is saved, empty too. A new
 * name keeps the value, and renames the setting in the access log too. Each opening starts from
 * the setting as it is now.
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
			<EditForm
				key={opened}
				entry={entry}
				workspaces={workspaces}
				open={open}
				onOpenChange={setOpen}
			/>
		</>
	);
}

/**
 * The setting as Linear opens an issue: its name as the title, in mono and upper case as typed,
 * which can be changed; its value, over as many lines as it runs, and its note under it; what
 * leaving a secret's value empty does, or why it can't be saved; then its kind, which stays, and
 * its workspaces as chips.
 *   (Vault) › (Production) › ANTHROPIC_API_KEY
 *   ANTHROPIC_API_KEY▏                         (typing "_team" → ANTHROPIC_API_KEY_TEAM)
 *   sk-ant-api03-…                             (a secret's field starts empty, its sample shown)
 *   The team key, from Anthropic's console
 *   Left empty, the saved value stays.
 *   ⚿ Secret   [agents] [✓ engine] [web]
 *                                            (Save)
 */
function EditForm({
	entry,
	workspaces,
	open,
	onOpenChange,
}: {
	entry: VaultEntry;
	workspaces: VaultWorkspace[];
	open: boolean;
	onOpenChange(open: boolean): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [failure, setFailure] = useState<string | null>(null);
	const secret = entry.kind === "secret";
	const Icon = KIND_ICONS[entry.kind];

	/** The name's field, the dialog's title. */
	const field = useRef<HTMLDivElement>(null);

	const form = useForm({
		schema: ChangeFormSchema,
		defaults: defaultsOf(entry),
		onSubmit: async (values) => {
			const change = { ...values, value: sentValue(entry, values.value) };
			const changed = await safe(changeEntry({ id: entry.id, form: change }));
			if (changed.errored()) return setFailure(t("errors.failed"));
			const outcome = changed.unwrap();
			if (outcome === "missing") return setFailure(t("errors.missing"));
			if (outcome === "taken")
				return setFailure(t("errors.taken", { env: t(`envs.${entry.env}`) }));
			router.refresh();
			onOpenChange(false);
		},
	});

	/**
	 * Under the fields: a field's error, else why saving failed, else, for a secret, whose field
	 * starts empty, that leaving it so keeps the saved value; for a variable, that it shows here.
	 */
	const errors = [form.errors.name, form.errors.value, form.errors.note].map(message);
	const hint = secret ? t("form.keepValue") : t("kindHints.variable");
	const note = noteOf({ errors, failed: failure, hint });

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t(`envs.${entry.env}`), entry.name]}
			onSubmit={form.handleSubmit}
			busy={form.submitting}
			footer={
				<ModalActions
					label={t("form.save")}
					track="change-vault-entry"
					busy={form.submitting}
					onCancel={() => onOpenChange(false)}
				/>
			}
		>
			<ModalTitleInput
				ref={field}
				value={form.state.name}
				onValue={(value) => form.set("name", value.toUpperCase())}
				placeholder={t(`samples.${entry.kind}.name`)}
				label={t("form.name")}
				invalid={errors.at(0) !== undefined}
				mono
			/>
			<ModalText
				label={t("form.value")}
				value={form.state.value}
				onValue={(value) => form.set("value", value)}
				placeholder={t(`samples.${entry.kind}.value`)}
				invalid={errors.at(1) !== undefined}
				secret={secret}
				mono
			/>
			<ModalLine
				label={t("form.note")}
				value={form.state.note}
				onValue={(value) => form.set("note", value)}
				placeholder={t(`samples.${entry.kind}.note`)}
				invalid={errors.at(2) !== undefined}
			/>
			<ModalNote text={note.text} tone={note.tone} />
			<ModalProperties>
				<span className="flex h-6 items-center gap-1.5 text-label-sm text-mute">
					<Icon className="size-3.5" aria-hidden />
					{t(`kinds.${entry.kind}`)}
				</span>
				<WorkspacesProperty
					workspaces={workspaces}
					chosen={form.state.workspaces}
					onChosen={(chosen) => form.set("workspaces", chosen)}
				/>
			</ModalProperties>
		</Modal>
	);
}

/**
 * The value the form sends, its line breaks escaped as the vault keeps it (escapeBreaks): a
 * variable's field as it is, emptied too; a secret's, or null to keep the saved one when the field
 * is left empty, as it starts.
 *   variable, ""           → ""          (now empty)
 *   secret, ""             → null        (kept)
 *   secret, "sk-new"       → "sk-new"
 *   secret, "-----BEGIN⏎…" → "-----BEGIN\n…"
 */
function sentValue(entry: VaultEntry, value: string): string | null {
	if (entry.kind === "secret" && value === "") return null;
	return escapeBreaks(value);
}

/**
 * The form as it opens: its name; a variable's value on its lines (unescapeBreaks), a secret's
 * never; its workspaces; its note, or none.
 *   variable APP_URL "https://xhire.net", no note → { name: "APP_URL", value: "https://…", note: "" }
 *   variable PEM "-----BEGIN\n…"                  → { name: "PEM", value: "-----BEGIN⏎…", … }
 *   secret DO_TOKEN                               → { name: "DO_TOKEN", value: "", … }
 */
function defaultsOf(entry: VaultEntry): ChangeForm {
	const note = entry.note === null ? "" : entry.note;
	const kept = { name: entry.name, workspaces: entry.workspaces, note };
	if (entry.value === null) return { ...kept, value: "" };
	return { ...kept, value: unescapeBreaks(entry.value) };
}

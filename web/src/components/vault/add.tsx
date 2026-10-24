"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEnv, VaultWorkspace } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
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
	ModalTitleInput,
	noteOf,
} from "@/components/common/modal";
import { useErrorMessage } from "@/components/vault/fields";
import { KindChips } from "@/components/vault/kind";
import { WorkspaceChips } from "@/components/vault/picker";
import { EntryFormSchema, NEW_ENTRY } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { addEntry } from "@/server/vault";

/**
 * Adds a setting to the environment: the page's primary action, in its navbar, and the dialog it
 * opens, fresh each time (a new key), so a value typed and cancelled is gone.
 */
export function AddEntry({ env, workspaces }: { env: VaultEnv; workspaces: VaultWorkspace[] }) {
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
			<Button track="add-vault-entry" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("add")}
			</Button>
			<AddForm key={opened} env={env} workspaces={workspaces} open={open} onOpenChange={setOpen} />
		</>
	);
}

/**
 * The setting as Linear writes an issue: its name as the title, in mono and upper case as it is
 * typed; its value and note on the lines under it; what its kind means, or why it can't be saved;
 * then its kind and workspaces as chips. The samples follow the kind, so the name, value and note
 * read as one setting.
 *   [Vault › Production › Add a setting]
 *   ANTHROPIC_API_KEY
 *   sk-ant-api03-…
 *   The team key, from Anthropic's console
 *   Never shown again once saved. It can be replaced, not read.
 *   [⚿ Secret] [◇ Variable]   [agents] [engine] [web]  Every workspace
 *   ─────────────────────────────── (Cancel) (Save)
 */
function AddForm({
	env,
	workspaces,
	open,
	onOpenChange,
}: {
	env: VaultEnv;
	workspaces: VaultWorkspace[];
	open: boolean;
	onOpenChange(open: boolean): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	/** The name's field, which the dialog focuses as it opens. */
	const field = useRef<HTMLDivElement>(null);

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
			onOpenChange(false);
		},
	});

	const { kind } = form.state;
	const errors = [form.errors.name, form.errors.value, form.errors.note].map(message);
	const note = noteOf({ errors, failed: failure, hint: t(`kindHints.${kind}`) });

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t(`envs.${env}`), t("form.addTitle")]}
			onSubmit={form.handleSubmit}
			busy={busy}
			initialFocus={field}
			footer={
				<ModalActions
					label={t("form.save")}
					track="save-vault-entry"
					busy={busy}
					onCancel={() => onOpenChange(false)}
				/>
			}
		>
			<ModalTitleInput
				ref={field}
				value={form.state.name}
				onValue={(value) => form.set("name", value.toUpperCase())}
				placeholder={t(`samples.${kind}.name`)}
				label={t("form.name")}
				invalid={errors.at(0) !== undefined}
				mono
			/>
			<ModalLine
				label={t("form.value")}
				value={form.state.value}
				onValue={(value) => form.set("value", value)}
				placeholder={t(`samples.${kind}.value`)}
				invalid={errors.at(1) !== undefined}
				secret={kind === "secret"}
				mono
			/>
			<ModalLine
				label={t("form.note")}
				value={form.state.note}
				onValue={(value) => form.set("note", value)}
				placeholder={t(`samples.${kind}.note`)}
				invalid={errors.at(2) !== undefined}
			/>
			<ModalNote text={note.text} tone={note.tone} />
			<ModalProperties>
				<KindChips kind={kind} onKind={(chosen) => form.set("kind", chosen)} />
				<WorkspaceChips
					workspaces={workspaces}
					chosen={form.state.workspaces}
					onChosen={(chosen) => form.set("workspaces", chosen)}
					several
				/>
			</ModalProperties>
		</Modal>
	);
}

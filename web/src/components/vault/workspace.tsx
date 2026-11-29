"use client";

import { safe } from "@xhire/common";
import type { VaultWorkspace } from "@xhire/db/schemas";
import { Boxes, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { RowActions, RowDate, RowText, rowVariants } from "@/components/common/list";
import { Modal, ModalActions, ModalNote, ModalTitleInput, noteOf } from "@/components/common/modal";
import { Tooltip } from "@/components/common/tooltip";
import { By } from "@/components/vault/by";
import { useErrorMessage } from "@/components/vault/fields";
import { nameOf } from "@/components/vault/people";
import { NEW_WORKSPACE, WorkspaceFormSchema } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { addWorkspace, removeWorkspace } from "@/server/vault";
import type { PersonByUser } from "@/vault/read";

/**
 * Declares a workspace, in every environment: the page's primary action, in its navbar at its size
 * (sm, 24px), and the dialog it opens, fresh each time.
 */
export function AddWorkspace() {
	const t = useTranslations("admin.vault.workspaces");
	/** Whether the dialog is open. */
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the form so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	/** Opens a fresh dialog: opened 2 → 3, a new key, an empty form. */
	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button size="sm" track="add-vault-workspace" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("add")}
			</Button>
			<WorkspaceForm key={opened} open={open} onOpenChange={setOpen} />
		</>
	);
}

/**
 * The workspace's name, as large as a title, in mono and lower case as it is typed, and under it
 * what it is for, or why it can't be saved.
 *   (Vault) › (Workspaces) › New workspace
 *   engine
 *   In every environment. Name it after the folder whose env file it fills.
 *                                            (Save)
 */
function WorkspaceForm({
	open,
	onOpenChange,
}: {
	/** Whether the dialog is open. */
	open: boolean;
	/** Told the dialog opened or closed: closed once the workspace is saved, or cancelled. */
	onOpenChange(open: boolean): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	/** Why the last save failed, in the note; null while none has. */
	const [failure, setFailure] = useState<string | null>(null);

	/** The name's field, which the dialog focuses as it opens. */
	const field = useRef<HTMLDivElement>(null);

	const form = useForm({
		schema: WorkspaceFormSchema,
		defaults: NEW_WORKSPACE,
		/**
		 * Declares the workspace, then reads the list again and closes; a failure, or a name declared
		 * already, says so in the note and stays open.
		 */
		onSubmit: async (values) => {
			const added = await safe(addWorkspace({ form: values }));
			if (added.errored()) return setFailure(t("errors.failed"));
			if (added.unwrap() === "taken") return setFailure(t("workspaces.taken"));
			router.refresh();
			onOpenChange(false);
		},
	});

	/** The name's error as its message, and the note: the error, else the failure, else the hint. */
	const error = message(form.errors.name);
	const note = noteOf({ errors: [error], failed: failure, hint: t("workspaces.nameHint") });

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("workspaces.title"), t("workspaces.addTitle")]}
			onSubmit={form.handleSubmit}
			busy={form.submitting}
			initialFocus={field}
			footer={
				<ModalActions
					label={t("form.save")}
					track="save-vault-workspace"
					busy={form.submitting}
					onCancel={() => onOpenChange(false)}
				/>
			}
		>
			<ModalTitleInput
				ref={field}
				value={form.state.name}
				onValue={(value) => form.set("name", value.toLowerCase())}
				placeholder={t("workspaces.namePlaceholder")}
				label={t("workspaces.name")}
				invalid={error !== undefined}
				mono
			/>
			<ModalNote text={note.text} tone={note.tone} />
		</Modal>
	);
}

/**
 * A declared workspace as one dense line, as xsocial lists its leads: its name; on hover, the way
 * to remove it; who declared it; and the day they did. One a setting is for stays, and says why in
 * the line, in red.
 *
 *   ▣  engine                                                          🗑  (A)  20 Oct
 *   ▣  web   A setting is for it. Move or remove that setting first.  🗑  (S)  22 Oct
 */
export function WorkspaceRow({
	workspace,
	people,
}: {
	/** The workspace shown. */
	workspace: VaultWorkspace;
	/** Everyone the list names, by their user id. */
	people: PersonByUser;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const format = useFormatter();
	const now = useNow();
	/** Whether removing it is under way, which turns its button off. */
	const [busy, setBusy] = useState(false);
	/** Whether the last removal was refused, as a setting is for it. */
	const [kept, setKept] = useState(false);
	/** The remove button's label, and who declared it when, on its avatar: "Declared by Galal 3 days ago". */
	const label = t("workspaces.remove", { name: workspace.name });
	const who = nameOf({ people, userId: workspace.createdBy, unknown: t("someone") });
	const declared = t("workspaces.declared", {
		who,
		when: format.relativeTime(workspace.createdAt, now),
	});

	/** Removes it; one a setting is for stays, and the line says why. */
	async function remove() {
		setBusy(true);
		const removed = await safe(removeWorkspace({ name: workspace.name }));
		setBusy(false);
		setKept(removed.succeeded() && removed.unwrap() === "in-use");
		router.refresh();
	}

	return (
		<li className={rowVariants()}>
			<Boxes className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText
				name={
					<code dir="ltr" className="shrink-0 font-mono text-body-md text-ink">
						{workspace.name}
					</code>
				}
			>
				<InUse show={kept} />
			</RowText>
			<RowActions>
				<Tooltip content={label}>
					<Button
						variant="ghost"
						size="icon"
						track="remove-vault-workspace"
						aria-label={label}
						disabled={busy}
						onClick={remove}
					>
						<Trash2 className="size-4" aria-hidden />
					</Button>
				</Tooltip>
			</RowActions>
			<By people={people} userId={workspace.createdBy} label={declared} />
			<RowDate at={workspace.createdAt} />
		</li>
	);
}

/** Why a workspace stayed, in red: a setting is for it. */
function InUse({
	show,
}: {
	/** Whether the last removal was refused. */
	show: boolean;
}) {
	const t = useTranslations("admin.vault.workspaces");
	if (!show) return null;
	return (
		<span role="alert" className="text-error">
			{t("inUse")}
		</span>
	);
}

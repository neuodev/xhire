"use client";

import { safeAsync } from "@xhire/common";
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
import type { People } from "@/vault/read";

/**
 * Declares a workspace, in every environment: the page's primary action, in its navbar, and the
 * dialog it opens, fresh each time.
 */
export function AddWorkspace() {
	const t = useTranslations("admin.vault.workspaces");
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the form so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button track="add-vault-workspace" onClick={start}>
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
 *   [Vault › Workspaces › New workspace]
 *   engine
 *   In every environment. Name it after the folder whose env file it fills.
 *   ─────────────────────────────── (Cancel) (Save)
 */
function WorkspaceForm({
	open,
	onOpenChange,
}: {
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
		schema: WorkspaceFormSchema,
		defaults: NEW_WORKSPACE,
		onSubmit: async (values) => {
			setBusy(true);
			const added = await safeAsync(() => addWorkspace({ form: values }));
			setBusy(false);
			if (added.errored()) return setFailure(t("errors.failed"));
			if (added.unwrap() === "taken") return setFailure(t("workspaces.taken"));
			router.refresh();
			onOpenChange(false);
		},
	});

	const error = message(form.errors.name);
	const note = noteOf({ errors: [error], failed: failure, hint: t("workspaces.nameHint") });

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("workspaces.title"), t("workspaces.addTitle")]}
			onSubmit={form.handleSubmit}
			busy={busy}
			initialFocus={field}
			footer={
				<ModalActions
					label={t("form.save")}
					track="save-vault-workspace"
					busy={busy}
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
export function WorkspaceRow({ workspace, people }: { workspace: VaultWorkspace; people: People }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const format = useFormatter();
	const now = useNow();
	const [busy, setBusy] = useState(false);
	const [kept, setKept] = useState(false);
	const label = t("workspaces.remove", { name: workspace.name });
	const who = nameOf({ people, userId: workspace.createdBy, unknown: t("someone") });
	const declared = t("workspaces.declared", {
		who,
		when: format.relativeTime(workspace.createdAt, now),
	});

	/** Removes it; one a setting is for stays, and the line says why. */
	async function remove() {
		setBusy(true);
		const removed = await safeAsync(() => removeWorkspace({ name: workspace.name }));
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
						className="size-7"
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
function InUse({ show }: { show: boolean }) {
	const t = useTranslations("admin.vault.workspaces");
	if (!show) return null;
	return (
		<span role="alert" className="text-error">
			{t("inUse")}
		</span>
	);
}

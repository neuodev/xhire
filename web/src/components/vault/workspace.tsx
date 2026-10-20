"use client";

import { safeAsync } from "@xhire/common";
import type { VaultWorkspace } from "@xhire/db/schemas";
import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Tooltip } from "@/components/common/tooltip";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { NEW_WORKSPACE, WorkspaceFormSchema } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { addWorkspace, removeWorkspace } from "@/server/vault";

/** Declares a workspace, in every environment: its name, in lower kebab-case. */
export function AddWorkspace() {
	const t = useTranslations("admin.vault.workspaces");
	const [open, setOpen] = useState(false);
	const [opened, setOpened] = useState(0);

	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button variant="secondary" track="add-vault-workspace" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("add")}
			</Button>
			<Modal open={open} onOpenChange={setOpen} title={t("addTitle")}>
				<WorkspaceForm key={opened} onDone={() => setOpen(false)} />
			</Modal>
		</>
	);
}

function WorkspaceForm({ onDone }: { onDone(): void }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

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
			onDone();
		},
	});

	return (
		<Form onSubmit={form.handleSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			<TextField
				id="vault-workspace-name"
				label={t("workspaces.name")}
				code
				value={form.state.name}
				onValue={(value) => form.set("name", value.toLowerCase())}
				placeholder={t("workspaces.namePlaceholder")}
				hint={t("workspaces.nameHint")}
				error={message(form.errors.name)}
			/>
			<Failure message={failure} />
			<FormActions
				label={t("form.save")}
				track="save-vault-workspace"
				busy={busy}
				onCancel={onDone}
			/>
		</Form>
	);
}

/**
 * A declared workspace as a hairline pill, with the way to remove it; one a setting is for stays,
 * and says why for a moment.
 */
export function WorkspaceChip({ workspace }: { workspace: VaultWorkspace }) {
	const t = useTranslations("admin.vault.workspaces");
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [kept, setKept] = useState(false);
	const label = t("remove", { name: workspace.name });

	async function remove() {
		setBusy(true);
		const removed = await safeAsync(() => removeWorkspace({ name: workspace.name }));
		setBusy(false);
		setKept(removed.succeeded() && removed.unwrap() === "in-use");
		router.refresh();
	}

	return (
		<li className="flex flex-col gap-1">
			<span className="inline-flex h-8 items-center gap-1 rounded-full border border-hairline bg-canvas ps-3 pe-1 text-body-md text-ink">
				<code className="font-mono text-body-sm">{workspace.name}</code>
				<Tooltip content={label}>
					<Button
						variant="ghost"
						size="icon"
						track="remove-vault-workspace"
						aria-label={label}
						disabled={busy}
						onClick={remove}
						className="size-6"
					>
						<X className="size-3.5" aria-hidden />
					</Button>
				</Tooltip>
			</span>
			<InUse show={kept} />
		</li>
	);
}

function InUse({ show }: { show: boolean }) {
	const t = useTranslations("admin.vault.workspaces");
	if (!show) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{t("inUse")}
		</span>
	);
}

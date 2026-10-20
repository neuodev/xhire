"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Tooltip } from "@/components/common/tooltip";
import { Failure, FormActions } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { removeEntry } from "@/server/vault";

/** Removes a setting from its environment, once the admin confirms. */
export function RemoveEntry({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const label = t("remove", { name: entry.name });
	const failure = failed ? t("errors.failed") : null;

	async function remove(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const removed = await safeAsync(() => removeEntry({ id: entry.id }));
		setBusy(false);
		setFailed(removed.errored());
		if (removed.errored()) return;
		setOpen(false);
		router.refresh();
	}

	return (
		<>
			<Tooltip content={label}>
				<Button
					variant="ghost"
					size="icon"
					track="remove-vault-entry"
					aria-label={label}
					onClick={() => setOpen(true)}
				>
					<Trash2 className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<Modal
				open={open}
				onOpenChange={setOpen}
				title={t("removeTitle", { name: entry.name })}
				description={t("removeDescription", { name: entry.name, env: t(`envs.${entry.env}`) })}
			>
				<Form onSubmit={remove} busy={busy} className="flex flex-col gap-4">
					<Failure message={failure} />
					<FormActions
						label={t("removeConfirm")}
						track="confirm-remove-vault-entry"
						busy={busy}
						onCancel={() => setOpen(false)}
						danger
					/>
				</Form>
			</Modal>
		</>
	);
}

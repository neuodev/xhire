"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/common/button";
import { Modal, ModalActions, ModalNote } from "@/components/common/modal";
import { Tooltip } from "@/components/common/tooltip";
import { removeEntry } from "@/server/vault";

/**
 * Removes a setting from its environment, once the admin confirms, in Linear's dialog: what
 * removing it does, as it can't be undone, and the way to do it.
 *   [Vault › Production › Remove APP_URL?]
 *   Anything pulling APP_URL from Production stops getting it. This can't be undone.
 *   ─────────────────────────────── (Cancel) (Remove)
 */
export function RemoveEntry({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const label = t("remove", { name: entry.name });
	const failure = failed ? t("errors.failed") : null;
	const env = t(`envs.${entry.env}`);

	/** Removes it, then reads the page again; a failure stays in the dialog. */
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
					className="size-7"
				>
					<Trash2 className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<Modal
				open={open}
				onOpenChange={setOpen}
				crumbs={[t("title"), env, t("removeTitle", { name: entry.name })]}
				onSubmit={remove}
				busy={busy}
				footer={
					<ModalActions
						label={t("removeConfirm")}
						track="confirm-remove-vault-entry"
						busy={busy}
						onCancel={() => setOpen(false)}
						danger
					/>
				}
			>
				<p className="text-body-md text-body">
					{t("removeDescription", { name: entry.name, env })}
				</p>
				<ModalNote text={failure} tone="error" />
			</Modal>
		</>
	);
}

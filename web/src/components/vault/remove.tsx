"use client";

import { safe } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Tooltip } from "@/components/common/tooltip";
import { removeEntry } from "@/server/vault";

/**
 * Removes a setting from its environment: a trash icon among the row's actions (entries.tsx), which
 * opens our confirm dialog (RemoveDialog).
 *   [🗑] → "Remove APP_URL?" … (Cancel) (Remove) → gone from the list
 */
export function RemoveEntry({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(false);
	const label = t("remove", { name: entry.name });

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
			<RemoveDialog entry={entry} open={open} onClose={() => setOpen(false)} />
		</>
	);
}

/**
 * Asks once before removing the setting (ConfirmDialog): what removing it does, as it can't be
 * undone. Remove spins until the list comes back without the setting; a failure says so in the
 * dialog, left open to try again.
 *   Remove APP_URL?
 *   Anything pulling APP_URL from Production stops getting it. This can't be undone.
 *                                                                  (Cancel) (Remove)
 */
export function RemoveDialog({
	entry,
	open,
	onClose,
}: {
	entry: VaultEntry;
	open: boolean;
	onClose(): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();

	/**
	 * Removes it, then reads the page again; true once it is gone, as ConfirmDialog asks. The
	 * dialog is left open, its Remove spinning, until the list comes back without the row, which
	 * takes the dialog with it: closing it first would leave the row on screen with nothing saying
	 * it is on its way out.
	 */
	async function remove(): Promise<boolean> {
		const removed = await safe(removeEntry({ id: entry.id }));
		if (removed.errored()) return false;
		router.refresh();
		return true;
	}

	return (
		<ConfirmDialog
			open={open}
			title={t("removeTitle", { name: entry.name })}
			description={t("removeDescription", { name: entry.name, env: t(`envs.${entry.env}`) })}
			action={t("removeConfirm")}
			danger
			track="remove-vault-entry"
			onConfirm={remove}
			onClose={onClose}
		/>
	);
}

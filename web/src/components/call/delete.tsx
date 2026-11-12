"use client";

import { safe } from "@xhire/common";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Tooltip } from "@/components/common/tooltip";

/**
 * Deletes a test call, all of it (server/playground.ts, deletePlaygroundCall), once confirmed: a
 * trash icon in the selected call's header (details.tsx). `remove` deletes it; `done` runs once it
 * is gone (the list reads itself again and selects the call after it). A delete that fails says so
 * in the dialog, to try again.
 *
 *   [🗑] → "Delete this test call?" … (Cancel) (Delete the call) → gone
 */
export function DeleteCall({ remove, done }: { remove(): Promise<void>; done(): void }) {
	const t = useTranslations("admin.playground.call.delete");
	const [open, setOpen] = useState(false);

	/** Deletes the call; true once it is gone, as ConfirmDialog asks. */
	async function confirm(): Promise<boolean> {
		const removed = await safe(remove());
		if (removed.errored()) return false;
		setOpen(false);
		done();
		return true;
	}

	return (
		<>
			<Tooltip content={t("label")}>
				<Button
					variant="ghost"
					size="icon"
					aria-label={t("label")}
					track="open-delete-playground-call"
					onClick={() => setOpen(true)}
				>
					<Trash2 className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<ConfirmDialog
				open={open}
				title={t("title")}
				description={t("description")}
				action={t("action")}
				danger
				track="delete-playground-call"
				onConfirm={confirm}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

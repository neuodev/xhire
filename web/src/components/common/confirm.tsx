"use client";

/** Linear's confirm dialog (ConfirmDialog), asking once before an action. */
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { safe } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";

/**
 * Linear's confirm dialog (DESIGN.md §7): its question at 15px in weight 600, what follows in grey
 * under it, both wrapping anywhere a word too long for the line must (a setting's name), then
 * "Cancel" and the action. Asks once before an action, then runs it (`onConfirm`): busy until it
 * answers, and once it is done until its caller closes the dialog or leaves the page. A failure
 * (false, or thrown) is the server's, so it is a toast (`failed`, or modal.failed), and the dialog
 * stays open to try again. Closing it (Cancel, Escape, the backdrop) cancels, except while the
 * action runs.
 *   <ConfirmDialog open title="Delete this draft?" description="This can't be undone."
 *     action="Delete the draft" danger track="delete-assessment" onConfirm={remove} onClose={…} />
 */
export function ConfirmDialog({
	open,
	title,
	description,
	action,
	danger = false,
	track,
	failed,
	onConfirm,
	onClose,
}: {
	/** Whether it is open. */
	open: boolean;
	/** Its question: "Delete this draft?". */
	title: string;
	/** What follows the question, in grey: "This can't be undone.". */
	description: string;
	/** The confirm button's label: what it does. */
	action: string;
	/** Red, for what cannot be undone. */
	danger?: boolean;
	/** The analytics id its buttons are tracked under, as confirm-… and cancel-…. */
	track: string;
	/** What a failure's toast says, when it can say more than modal.failed. */
	failed?: string;
	/** Runs the action; true once done, false (or thrown) for a failure. */
	onConfirm(): Promise<boolean>;
	/** Told when it is cancelled: Cancel, Escape or the backdrop. */
	onClose(): void;
}) {
	const t = useTranslations("modal");
	/** Whether the action is running, or done until the dialog closes. */
	const [busy, setBusy] = useState(false);

	/** Each opening starts afresh, not busy, as React lets state follow a prop. */
	const [shown, setShown] = useState(open);
	if (open !== shown) {
		setShown(open);
		setBusy(false);
	}

	/** Runs the action, staying busy once it is done; a failure leaves the dialog open to retry. */
	async function confirm() {
		setBusy(true);
		const done = await safe(onConfirm);
		/** Done: it stays busy until its caller closes it. Anything else is a failure, said below. */
		if (!done.errored() && done.unwrap()) return;
		setBusy(false);
		toast.error(failed ?? t("failed"));
	}

	return (
		<AlertDialog.Root open={open} onOpenChange={(next) => next || busy || onClose()}>
			<AlertDialog.Portal>
				<AlertDialog.Backdrop className={dialogBackdrop} />
				<AlertDialog.Popup className={dialogPopup}>
					<AlertDialog.Title className="wrap-anywhere text-section text-ink">
						{title}
					</AlertDialog.Title>
					<AlertDialog.Description className="-mt-2 wrap-anywhere text-body-md text-mute">
						{description}
					</AlertDialog.Description>
					<div className="flex justify-end gap-2">
						<AlertDialog.Close
							disabled={busy}
							render={<Button variant="secondary" track={`cancel-${track}`} />}
						>
							{t("cancel")}
						</AlertDialog.Close>
						<Button
							variant={danger ? "danger" : "primary"}
							track={`confirm-${track}`}
							busy={busy}
							onClick={confirm}
						>
							{action}
						</Button>
					</div>
				</AlertDialog.Popup>
			</AlertDialog.Portal>
		</AlertDialog.Root>
	);
}

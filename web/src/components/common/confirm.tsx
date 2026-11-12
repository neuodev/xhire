"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { safe } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";

/**
 * Linear's confirm dialog (DESIGN.md §7): its question at 15px in weight 600, what follows in grey
 * under it, both wrapping anywhere a word too long for the line must (a setting's name), then
 * "Cancel" and the action. Asks once before an action, then runs it (`onConfirm`): busy until it
 * answers, and once it is done until its caller closes the dialog or leaves the page. A failure
 * (false, or thrown) says so in the dialog, left open to try again. Closing it (Cancel, Escape,
 * the backdrop) cancels, except while the action runs.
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
	onConfirm,
	onClose,
}: {
	open: boolean;
	title: string;
	description: string;
	/** The confirm button's label: what it does. */
	action: string;
	/** Red, for what cannot be undone. */
	danger?: boolean;
	/** The analytics id its buttons are tracked under, as confirm-… and cancel-…. */
	track: string;
	onConfirm(): Promise<boolean>;
	onClose(): void;
}) {
	const t = useTranslations("modal");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	/** Each opening starts afresh, neither busy nor failed, as React lets state follow a prop. */
	const [shown, setShown] = useState(open);
	if (open !== shown) {
		setShown(open);
		setBusy(false);
		setFailed(false);
	}

	/** Runs the action, staying busy once it is done; a failure leaves the dialog open to retry. */
	async function confirm() {
		setBusy(true);
		setFailed(false);
		const done = await safe(onConfirm);
		if (!done.errored() && done.unwrap()) return;
		setBusy(false);
		setFailed(true);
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
					<Failed show={failed} />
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

/** That the last try failed, in the dialog. */
function Failed({ show }: { show: boolean }) {
	const t = useTranslations("modal");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failed")}
		</p>
	);
}

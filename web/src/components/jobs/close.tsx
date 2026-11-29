"use client";

/** Closing a job from its navbar (CloseJob), once the recruiter confirms. */
import { AlertDialog } from "@base-ui/react/alert-dialog";
import type { JobId } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
import { closeJob } from "@/server/jobs";

/**
 * Closes an open job after the recruiter confirms, as it can't be reopened: a button in the job's
 * navbar, at the header's size (sm, 24px), opening the dialog that asks.
 */
export function CloseJob({
	jobId,
}: {
	/** The job it closes. */
	jobId: JobId;
}) {
	const t = useTranslations("job.close");
	/** Whether the job is closing, which keeps the confirm button from being pressed twice. */
	const [closing, startClosing] = useTransition();

	return (
		<AlertDialog.Root>
			<AlertDialog.Trigger render={<Button variant="secondary" size="sm" track="close-job" />}>
				{t("button")}
			</AlertDialog.Trigger>
			<AlertDialog.Portal>
				<AlertDialog.Backdrop className={dialogBackdrop} />
				<AlertDialog.Popup className={dialogPopup}>
					<AlertDialog.Title className="text-heading-md text-ink">{t("title")}</AlertDialog.Title>
					<AlertDialog.Description className="-mt-2 text-body-md text-body">
						{t("description")}
					</AlertDialog.Description>
					<div className="flex justify-end gap-2">
						<AlertDialog.Close render={<Button variant="ghost" track="cancel-close-job" />}>
							{t("cancel")}
						</AlertDialog.Close>
						<Button
							track="confirm-close-job"
							disabled={closing}
							onClick={() => startClosing(() => closeJob(jobId))}
						>
							{t("button")}
						</Button>
					</div>
				</AlertDialog.Popup>
			</AlertDialog.Portal>
		</AlertDialog.Root>
	);
}

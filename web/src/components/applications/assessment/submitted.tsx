"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import review from "@/components/applications/drawings/review.svg";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopupNotice } from "@/components/common/dialog";
import { Picture } from "@/components/common/picture";

/**
 * That the assessment is submitted and in review, over the assessment the candidate just submitted
 * (SubmitDialog opens it once the repository is accepted). It closes with its ×, Escape or a click
 * outside, which `onClose` answers by leading back to the application.
 */
export function SubmittedDialog({ open, onClose }: { open: boolean; onClose(): void }) {
	const t = useTranslations("application.assessment.submitted");
	const modal = useTranslations("modal");

	return (
		<Dialog.Root open={open} onOpenChange={(next) => next || onClose()}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className={dialogPopupNotice}>
					<Dialog.Close
						aria-label={modal("close")}
						render={
							<Button
								variant="ghost"
								size="icon"
								track="close-submitted-assessment"
								className="absolute end-3 top-3"
							/>
						}
					>
						<X className="size-4" aria-hidden />
					</Dialog.Close>
					<Lens />
					<Dialog.Title className="mt-5 font-semibold text-body-lg text-ink">
						{t("title")}
					</Dialog.Title>
					<Dialog.Description className="mt-1.5 text-body text-body-md">
						{t("body")}
					</Dialog.Description>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * A page of code behind its dashed copy, a lens circling 3px around its spot over the lines as
 * they are read, still under reduced motion (drawings/review.svg). The view is cropped to the
 * drawing, the lens's circle and strokes included.
 */
function Lens() {
	return <Picture src={review} />;
}

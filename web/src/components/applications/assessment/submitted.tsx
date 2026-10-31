"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import review from "@/components/applications/drawings/review.svg";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopupNotice } from "@/components/common/dialog";
import { Picture } from "@/components/common/picture";

/** The query the application's page opens with right after its assessment is submitted. */
export const SUBMITTED = { assessment: "submitted" };

/**
 * That the assessment is submitted and in review, over the application's page the candidate is
 * led back to (SubmitForm adds SUBMITTED to its address). It closes with its ×, Escape or a click
 * outside, which drops the query, so a reload or a later visit doesn't show it again.
 */
export function SubmittedDialog() {
	const t = useTranslations("application.assessment.submitted");
	const modal = useTranslations("modal");
	const router = useRouter();
	const pathname = usePathname();
	const query = useSearchParams();
	const [closed, setClosed] = useState(false);
	const open = !closed && query.get("assessment") === SUBMITTED.assessment;

	/** Closes it at once, and drops the query as the page reloads without it. */
	function close() {
		setClosed(true);
		router.replace(pathname, { scroll: false });
	}

	return (
		<Dialog.Root open={open} onOpenChange={(next) => next || close()}>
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

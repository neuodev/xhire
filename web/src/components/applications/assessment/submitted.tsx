"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopupNotice } from "@/components/common/dialog";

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
 * A page of code behind its dashed copy, a lens circling in place over its lines as they are
 * read (animate-orbit, still for reduced motion). The view is cropped to the drawing, the lens's
 * 3px circle and the strokes included.
 */
function Lens() {
	return (
		<svg
			width="75"
			height="95"
			viewBox="29 11 75 95"
			fill="none"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="overflow-visible"
		>
			<rect
				x="38"
				y="20"
				width="64"
				height="84"
				rx="16"
				strokeDasharray="3 4.5"
				className="stroke-faint"
			/>
			<rect
				x="30"
				y="12"
				width="64"
				height="84"
				rx="16"
				className="fill-canvas-elevated stroke-mute"
			/>
			<path d="M44 30h16" className="stroke-body" />
			<path d="M44 44h36M44 56h28M50 68h24M44 80h18" className="stroke-faint" />
			<g className="motion-safe:animate-orbit">
				<circle
					cx="84"
					cy="64"
					r="13"
					fillOpacity=".6"
					className="fill-canvas-elevated stroke-body"
				/>
				<path d="M77 60a8 8 0 0 1 5-4.5" className="stroke-faint" />
				<path d="M93.5 73.5 101 81" strokeWidth="3" className="stroke-body" />
			</g>
		</svg>
	);
}

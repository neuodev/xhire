"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup, dialogPopupWide } from "@/components/common/dialog";

/**
 * DESIGN.md's dialog, as every vault form and confirmation opens in: its title, a close button,
 * a line on what it does, and what it holds. Its opener keeps it open or closed (open,
 * onOpenChange); Escape, a click outside and the close button all ask it to close.
 */
export function Modal({
	open,
	onOpenChange,
	title,
	description,
	wide,
	children,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	title: string;
	description?: string;
	/** A wider dialog, scrolling within the page, for a form holding a file's worth of text. */
	wide?: boolean;
	children: ReactNode;
}) {
	const t = useTranslations("admin.vault");
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className={wide === true ? dialogPopupWide : dialogPopup}>
					<header className="flex items-center justify-between gap-4">
						<Dialog.Title className="min-w-0 break-words text-heading-md text-ink">
							{title}
						</Dialog.Title>
						<Dialog.Close
							aria-label={t("close")}
							title={t("close")}
							render={
								<Button variant="ghost" size="icon" track="close-vault-dialog" className="-me-2" />
							}
						>
							<X className="size-4" aria-hidden />
						</Dialog.Close>
					</header>
					<Description text={description} />
					{children}
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

function Description({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return <Dialog.Description className="-mt-2 text-body-md text-body">{text}</Dialog.Description>;
}

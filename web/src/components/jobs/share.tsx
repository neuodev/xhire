"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Check, Copy, Link2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
import { useCopy } from "@/hooks/copy";

/**
 * The job just went live: its public link, to copy and share with candidates. Closing it, by
 * the close button, Escape or a click outside, calls onClose. Focus starts on the dialog
 * itself, so no button wears a focus ring before the recruiter reaches for one.
 */
export function Published({ link, onClose }: { link: string | null; onClose(): void }) {
	const t = useTranslations("job.share");
	const popup = useRef<HTMLDivElement>(null);

	return (
		<Dialog.Root open={link !== null} onOpenChange={(open) => open || onClose()}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup ref={popup} initialFocus={popup} className={dialogPopup}>
					<header className="flex items-center justify-between gap-4">
						<Dialog.Title className="text-heading-md text-ink">{t("title")}</Dialog.Title>
						<Dialog.Close
							aria-label={t("close")}
							title={t("close")}
							render={<Button variant="ghost" size="icon" track="close-share" className="-me-2" />}
						>
							<X className="size-4" aria-hidden />
						</Dialog.Close>
					</header>
					<Dialog.Description className="-mt-2 text-body-md text-body">
						{t("description")}
					</Dialog.Description>
					<LinkField link={link} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * The link as text, centered and without its scheme (xhire.net/aB3x9Kq), above the button
 * copying it whole.
 */
export function LinkField({ link }: { link: string | null }) {
	const t = useTranslations("job.share");
	const { copied, copy } = useCopy();
	if (link === null) return null;

	return (
		<div className="flex flex-col gap-3">
			<p
				dir="ltr"
				className="truncate rounded-sm border border-hairline bg-canvas px-3 py-2.5 text-center font-mono text-body-md text-ink"
			>
				{link.replace(/^https?:\/\//, "")}
			</p>
			<Button className="w-full" track="copy-link" onClick={() => copy(link)}>
				<CopyIcon copied={copied} />
				{t(copied ? "copied" : "copyLink")}
			</Button>
		</div>
	);
}

/**
 * A job's public link as a button saying so, copying it without showing it: the action of the
 * applicants' empty page. "Copy link", then "Copied" for a moment after.
 */
export function CopyLinkButton({ link }: { link: string }) {
	const t = useTranslations("job.share");
	const { copied, copy } = useCopy();
	return (
		<Button track="copy-link" onClick={() => copy(link)}>
			<CopyIcon copied={copied} />
			{t(copied ? "copied" : "copyLink")}
		</Button>
	);
}

/** A job's public link from the jobs list: an icon button copying it. */
export function CopyLink({ link }: { link: string }) {
	const t = useTranslations("job.share");
	const { copied, copy } = useCopy();
	const label = t(copied ? "copied" : "copyLink");

	return (
		<Button
			variant="ghost"
			size="icon"
			track="copy-link"
			aria-label={label}
			title={label}
			onClick={() => copy(link)}
		>
			<LinkIcon copied={copied} />
		</Button>
	);
}

/**
 * A draft's place for the same button, disabled: it has no public link until it is published.
 * A disabled button takes no pointer, so the hint sits on its wrapper.
 */
export function NoLink() {
	const t = useTranslations("job.share");
	return (
		<span title={t("noLink")} className="shrink-0">
			<Button variant="ghost" size="icon" disabled aria-label={t("noLink")}>
				<Link2 className="size-4" aria-hidden />
			</Button>
		</span>
	);
}

/** A copy button's icon: a check for a moment after copying, the copy icon otherwise. */
function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}

/** The jobs list's copy button's icon: a check for a moment after copying, the link otherwise. */
function LinkIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Link2 className="size-4" aria-hidden />;
}

"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Check, Copy, Link2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { Button } from "@/components/common/button";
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
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
				<Dialog.Popup
					ref={popup}
					initialFocus={popup}
					className="fixed inset-x-0 top-[20vh] z-50 mx-auto flex w-full max-w-md flex-col gap-5 rounded-md border border-hairline bg-canvas-elevated p-6 text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none"
				>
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
function LinkField({ link }: { link: string | null }) {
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

function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}

function LinkIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Link2 className="size-4" aria-hidden />;
}

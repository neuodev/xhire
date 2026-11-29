"use client";

import { safe } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { signOut } from "@/auth/actions";
import { Button, ButtonLink } from "@/components/common/button";
import { Missing } from "@/components/common/missing";
import { ToastAction } from "@/components/common/toaster";
import { isNavigation } from "@/navigation";

/** The id of the toast a failed sign-out shows, so there is one at a time, gone once tried again. */
const FAILED_TOAST_ID = "private-preview-sign-out-failed";

/**
 * What the preview deployment (p.xhire.net) shows an account not on its allowlist
 * (deployment/allowlist.ts), which the proxy sends here from any page: laid out as the 404 page is,
 * everything in the middle of a screen lit faintly from the top, the illustration, the page's name,
 * one muted line, and two ways on: the product, where their account works, or signing out.
 */
export function PrivatePreview({
	productUrl,
	signingOut,
	onSignOut,
}: {
	/** The product's address, e.g. https://xhire.net. */
	productUrl: string;
	/** Whether signing out is under way, which keeps its button busy. */
	signingOut: boolean;
	/** Signs out of this browser's session, back to sign-in. */
	onSignOut(): void;
}) {
	const t = useTranslations("privatePreview");

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center bg-linear-to-b from-canvas-elevated to-50% to-canvas px-8 py-16 text-center">
			<Missing />
			<h1 className="mt-6 font-medium text-body-lg text-ink">{t("title")}</h1>
			<p className="mt-3 max-w-md text-body-md text-mute">{t("description")}</p>
			<div className="mt-6 flex items-center gap-2">
				<ButtonLink href={productUrl} track="private-preview-product">
					{t("product")}
				</ButtonLink>
				<Button
					variant="ghost"
					track="private-preview-sign-out"
					busy={signingOut}
					onClick={onSignOut}
				>
					{t("signOut")}
				</Button>
			</div>
		</main>
	);
}

/** The page's private preview, signing out of this browser's session, back to sign-in. */
export function PrivatePreviewPage({
	productUrl,
}: {
	/** The product's address, e.g. https://xhire.net. */
	productUrl: string;
}) {
	const t = useTranslations("account");
	const [signingOut, setSigningOut] = useState(false);

	/**
	 * Signs out, which opens sign-in (auth/actions.ts): the button stays busy until the page goes,
	 * and only a failure of the sign-out itself is told, in a toast that tries again.
	 */
	async function signOutToSignIn() {
		toast.dismiss(FAILED_TOAST_ID);
		setSigningOut(true);
		const done = await safe(signOut());
		if (done.succeeded() || isNavigation(done.error())) return;
		setSigningOut(false);
		const retryButton = (
			<ToastAction track="retry-private-preview-sign-out" onClick={signOutToSignIn}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t("failed"), { id: FAILED_TOAST_ID, action: retryButton });
	}

	return (
		<PrivatePreview productUrl={productUrl} signingOut={signingOut} onSignOut={signOutToSignIn} />
	);
}

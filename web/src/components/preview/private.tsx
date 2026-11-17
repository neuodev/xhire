"use client";

import { useClerk } from "@clerk/nextjs";
import { route } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, ButtonLink } from "@/components/common/button";
import { Missing } from "@/components/common/missing";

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

/** The page's private preview, signing out through Clerk, back to sign-in. */
export function PrivatePreviewPage({ productUrl }: { productUrl: string }) {
	const { signOut } = useClerk();
	const [signingOut, setSigningOut] = useState(false);

	/** Signs out, the button busy until Clerk has, then lands on sign-in. */
	function signOutToSignIn() {
		setSigningOut(true);
		void signOut({ redirectUrl: route("signIn") });
	}

	return (
		<PrivatePreview productUrl={productUrl} signingOut={signingOut} onSignOut={signOutToSignIn} />
	);
}

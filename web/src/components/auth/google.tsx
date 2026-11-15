"use client";

import { route } from "@xhire/common";
import type { SignUpType } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";

import { routeBack } from "@/auth/back";
import type { GoogleNotice } from "@/components/auth/schema";
import { Google } from "@/components/brands";
import { Button } from "@/components/common/button";
import { ToastAction } from "@/components/common/toaster";

/** The toast Google's return shows, by id, so it shows once however often the page draws. */
const NOTICE_TOAST_ID = "google";

/**
 * Leaving for Google (app/auth/google, routeGoogle): `leaving` from `leave` until the browser has
 * gone, for a button to show it is under way. Back from Google, a browser that kept the page in
 * its cache shows it as it was left; it is made ready again, `onBack` undoing the rest (closing
 * sign-up's dialog), so what was typed stays and nothing stays busy. A page not kept loads afresh.
 */
export function useLeaveForGoogle(onBack?: () => void): {
	leaving: boolean;
	leave(href: string): void;
} {
	const [leaving, setLeaving] = useState(false);
	const restore = useEffectEvent((event: PageTransitionEvent) => {
		if (!event.persisted) return;
		setLeaving(false);
		onBack?.();
	});
	useEffect(() => {
		if (!leaving) return;
		window.addEventListener("pageshow", restore);
		return () => window.removeEventListener("pageshow", restore);
	}, [leaving]);

	function leave(href: string) {
		setLeaving(true);
		window.location.assign(href);
	}
	return { leaving, leave };
}

/**
 * Where Continue with Google goes: with sign-up's type, none from sign-in, and the way back.
 *   ({ type: "candidate", back: "/c/jobs" }) → "/auth/google?type=candidate&redirectUrl=%2Fc%2Fjobs"
 *   ({ type: null, back: null })             → "/auth/google"
 */
export function routeGoogle({ type, back }: { type: SignUpType | null; back: string | null }) {
	if (type === null) return routeBack("google", back);
	if (back === null) return route("google", {}, { query: { type } });
	return route("google", {}, { query: { type, redirectUrl: back } });
}

/**
 * What Google's return says as a toast, once: why it signed no one in, with Try again (`retry`),
 * or too many tries, which waits a minute. The lines under sign-up's title are not toasts. The
 * ?google= it came in goes from the address, so a refresh does not say it again.
 */
export function useGoogleToast({ notice, retry }: { notice: GoogleNotice | null; retry(): void }) {
	const t = useTranslations("auth");
	const show = useEffectEvent((shown: GoogleNotice) => {
		const url = new URL(window.location.href);
		url.searchParams.delete("google");
		window.history.replaceState(null, "", url);
		if (shown === "taken") return;
		if (shown === "limited") return void toast.error(t("limited"), { id: NOTICE_TOAST_ID });
		const retryButton = (
			<ToastAction track="retry-google" onClick={retry}>
				{t("google.retry")}
			</ToastAction>
		);
		toast.error(t(`google.${shown}`), { id: NOTICE_TOAST_ID, action: retryButton });
	});
	useEffect(() => {
		if (notice !== null) show(notice);
	}, [notice]);
}

/**
 * Continue with Google: Button's secondary, Google's mark before its label, the spinner in its place
 * while it leaves for Google.
 */
export function GoogleButton({ busy, onClick }: { busy: boolean; onClick(): void }) {
	const t = useTranslations("auth.google");
	return (
		<Button
			variant="secondary"
			track="continue-with-google"
			busy={busy}
			onClick={onClick}
			className="w-full"
		>
			<GoogleMark busy={busy} />
			{t("continue")}
		</Button>
	);
}

/** Google's mark (brands.tsx) before the label; none while busy, the spinner in its place. */
function GoogleMark({ busy }: { busy: boolean }) {
	if (busy) return null;
	return <Google className="size-3.5 shrink-0" />;
}

/** "or" between Google and the email form, a hairline either side. */
export function Or() {
	const t = useTranslations("auth.google");
	return (
		<p className="flex items-center gap-2.5 text-meta text-tertiary before:h-px before:flex-1 before:bg-hairline after:h-px after:flex-1 after:bg-hairline">
			{t("or")}
		</p>
	);
}

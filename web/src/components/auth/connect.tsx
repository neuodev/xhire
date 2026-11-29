"use client";

import { safe } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { AuthCard, AuthLink } from "@/components/auth/card";
import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { ToastAction } from "@/components/common/toaster";

/** The failure toast's id, so Try again replaces it rather than stacking another. */
const FAILED_TOAST_ID = "connect-app-failed";

/** The app asking, as the page names it: "ChatGPT", and where it is served from, "chatgpt.com". */
type App = { name: string; host: string };

/**
 * The consent page: an MCP client asking to act as the signed-in account, which they connect or
 * cancel. Connecting stays busy until the browser leaves for the app; our failure is a toast whose
 * Try again connects again. The action comes from the page (auth/connect.ts), so stories can stand
 * in for it.
 */
export function ConnectApp({
	app,
	email,
	cancelUrl,
	connect,
}: {
	app: App;
	email: string;
	/** The address that sends the user back to the app without connecting it. */
	cancelUrl: string;
	/** Connects the app, giving the address that sends the user back to it. */
	connect(): Promise<string>;
}) {
	const t = useTranslations("auth.connect");
	const [busy, setBusy] = useState(false);

	/** Connects the app and goes back to it. */
	async function submit() {
		toast.dismiss(FAILED_TOAST_ID);
		setBusy(true);
		const connected = await safe(connect());
		if (connected.errored()) return fail();
		track("app-connected", { app: app.host });
		window.location.assign(connected.unwrap());
	}

	/** Our side failed: the button ready again, and the toast with Try again. */
	function fail() {
		setBusy(false);
		const retryButton = (
			<ToastAction track="retry-connect-app" onClick={submit}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t("failed", { app: app.name }), { id: FAILED_TOAST_ID, action: retryButton });
	}

	return (
		<ConnectAppCard app={app} email={email} cancelUrl={cancelUrl} busy={busy} onConnect={submit} />
	);
}

/**
 * The consent card, drawn from what it is handed, so a story can draw each state as it is. The
 * line names the app by its host, which it can't fake, as its name it can.
 *
 *              Connect ChatGPT
 *              galal@xhire.net
 *   ╭──────────────────────────────────────╮
 *   │ chatgpt.com will be able to use      │
 *   │ Xhire as this account.               │
 *   │ (              Connect             ) │
 *   ╰──────────────────────────────────────╯
 *                   Cancel
 */
export function ConnectAppCard({
	app,
	email,
	cancelUrl,
	busy,
	onConnect,
}: {
	app: App;
	email: string;
	cancelUrl: string;
	/** Connecting, until the browser leaves for the app. */
	busy: boolean;
	onConnect(): void;
}) {
	const t = useTranslations("auth.connect");
	const cancelLink = (
		<AuthLink href={cancelUrl} track="cancel-connect-app">
			{t("cancel")}
		</AuthLink>
	);
	return (
		<AuthCard title={t("title", { app: app.name })} description={email} foot={cancelLink}>
			<div className="flex flex-col gap-3">
				<p className="text-menu text-tertiary wrap-anywhere">{t("access", { host: app.host })}</p>
				<Button track="connect-app" busy={busy} onClick={onConnect} className="w-full">
					{t("connect")}
				</Button>
			</div>
		</AuthCard>
	);
}

/**
 * The consent card while the app's document is read, in its shape: the title and the account, the
 * card with its line and its button, and Cancel under it. `label` says it to screen readers.
 */
export function ConnectAppSkeleton({ label }: { label: string }) {
	return (
		<div className="flex w-full max-w-[360px] flex-col items-center gap-4">
			<span className="sr-only" role="status">
				{label}
			</span>
			<div className="flex flex-col items-center gap-1">
				<Skeleton className="h-8 w-44" />
				<Skeleton className="h-4 w-32" />
			</div>
			<div className="flex w-full flex-col gap-3 rounded-[10px] bg-card p-4 shadow-card">
				<Skeleton className="h-4 w-full" />
				<Skeleton className="h-7 w-full rounded-pill" />
			</div>
			<Skeleton className="h-4 w-12" />
		</div>
	);
}

/**
 * The consent page for a request whose app, or the address it would send the user back to, we
 * can't trust: there is nothing to connect, and nowhere safe to send them.
 */
export function UnknownApp() {
	const t = useTranslations("auth.connect.unknown");
	return (
		<AuthCard title={t("title")}>
			<p className="text-menu text-tertiary">{t("about")}</p>
		</AuthCard>
	);
}

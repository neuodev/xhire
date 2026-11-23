"use client";

import { safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/common/button";
import { ToastAction } from "@/components/common/toaster";
import { Tooltip } from "@/components/common/tooltip";
import { isNavigation } from "@/navigation";

/**
 * A settings row's action as an icon, with what it does in a tooltip: signing a browser out,
 * disconnecting an app. It waits while it runs, then shows the page as it is now; an action that
 * navigates (signing this browser out opens sign-in) waits until the page goes. A failure is told
 * in a toast whose Try again runs it again.
 */
export function RowAction({
	label,
	icon,
	track,
	failed,
	retry,
	run,
}: {
	/** What it does, in its tooltip and to screen readers: "Disconnect". */
	label: string;
	/** Its 16px icon. */
	icon: ReactNode;
	/** Its analytics id; the toast's Try again is "retry-" and the same. */
	track: string;
	/** The toast's message: "We couldn't sign out." */
	failed: string;
	/** The toast's button: "Try again". */
	retry: string;
	/** The action, a server action's call. */
	run(): Promise<void>;
}) {
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	/** The id of the row's failure toast, so it shows once however often the action fails. */
	const toastId = useId();

	async function act() {
		toast.dismiss(toastId);
		setBusy(true);
		const done = await safe(run());
		if (done.errored() && isNavigation(done.error())) return;
		setBusy(false);
		if (done.succeeded()) return router.refresh();
		const retryButton = (
			<ToastAction track={`retry-${track}`} onClick={act}>
				{retry}
			</ToastAction>
		);
		toast.error(failed, { id: toastId, action: retryButton });
	}

	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon"
				track={track}
				aria-label={label}
				disabled={busy}
				onClick={act}
			>
				{icon}
			</Button>
		</Tooltip>
	);
}

"use client";

import { type OrgId, safe } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { Properties, Property, PropertyCard } from "@/components/common/document";
import { Switch } from "@/components/common/switch";
import { ToastAction } from "@/components/common/toaster";

/** A company's early access in /admin (EarlyAccess): the switch letting it in from the waitlist. */

/** The id of the toast a failed change shows, so there is one at a time, gone once tried again. */
const FAILED_TOAST_ID = "early-access-failed";

/**
 * A company's early access, in a card of properties beside its members: the switch letting it in
 * from the waitlist, its whole team with it. It flips at once; a failure flips it back and says so
 * in a toast that tries again. The action comes from the page (server/admin.ts), so stories can
 * stand in for it.
 *
 *   ┌ Access ────────────────┐
 *   │ Early access   (    ●) │
 *   └────────────────────────┘
 */
export function EarlyAccess({
	companyId,
	on,
	setEarlyAccess,
}: {
	/** The company whose access the switch sets. */
	companyId: OrgId;
	/** Whether the company is let in now. */
	on: boolean;
	/** Lets the company in from the waitlist, or back onto it (server/admin.ts). */
	setEarlyAccess(change: { companyId: string; on: boolean }): Promise<void>;
}) {
	const t = useTranslations("admin.company");
	/** What the switch shows: `on` as saved, or the flip on its way (useOptimistic). */
	const [checked, showChecked] = useOptimistic(on);
	/** Runs the save as a transition, so the optimistic flip shows while it is on its way. */
	const [, startTransition] = useTransition();

	/**
	 * Flips the switch at once, then saves it. Saved, the page reads it afresh (setEarlyAccess
	 * revalidates), so `on` agrees; failed, the switch falls back to `on` by itself and a toast
	 * offers to try again.
	 */
	function flip(enabled: boolean) {
		toast.dismiss(FAILED_TOAST_ID);
		startTransition(async () => {
			showChecked(enabled);
			const saved = await safe(setEarlyAccess({ companyId, on: enabled }));
			if (saved.succeeded()) return;
			/** A failure: the toast's Try again flips it the same way again. */
			const retryButton = (
				<ToastAction track="retry-early-access" onClick={() => flip(enabled)}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(t("earlyAccessFailed"), { id: FAILED_TOAST_ID, action: retryButton });
		});
	}

	return (
		<Properties label={t("access")} beside="list">
			<PropertyCard title={t("access")}>
				<Property label={t("earlyAccess")} id="early-access">
					<Switch id="early-access" checked={checked} onChange={flip} track="early-access" />
				</Property>
			</PropertyCard>
		</Properties>
	);
}

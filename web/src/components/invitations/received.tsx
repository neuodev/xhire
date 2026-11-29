"use client";

/**
 * The invitee's side of an invitation, shared by onboarding, the waitlist and the company switcher:
 * accepting it, and who sent it.
 */

import { safe } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { ToastAction } from "@/components/common/toaster";
import type { AcceptResult } from "@/components/invitations/schema";

/** Accepting an invitation (server/organizations.ts), handed down so stories can stand in. */
export type AcceptInvitation = (id: string) => Promise<AcceptResult>;

/**
 * Accepts invitations: joined, it opens `next` with a toast; gone meanwhile, a toast and the page
 * read afresh, which drops it; failed, a toast that tries again. `joining` is the one on its way.
 */
export function useAcceptInvitation({
	acceptInvitation,
	next,
	from,
}: {
	acceptInvitation: AcceptInvitation;
	next: string;
	/** Where it is accepted, for analytics. */
	from: "onboarding" | "waitlist" | "switcher";
}) {
	const t = useTranslations("invitation");
	const router = useRouter();
	const [joining, setJoining] = useState<ReceivedInvitation["id"] | null>(null);

	async function accept(invitation: ReceivedInvitation) {
		const company = invitation.orgName;
		const toastId = `accept-${invitation.id}`;
		toast.dismiss(toastId);
		setJoining(invitation.id);
		const accepting = await safe(acceptInvitation(invitation.id));
		if (accepting.errored()) {
			setJoining(null);
			const retryButton = (
				<ToastAction track="retry-accept-invitation" onClick={() => accept(invitation)}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(t("failed", { company }), { id: toastId, action: retryButton });
			return;
		}
		const result = accepting.unwrap();
		if (result === "gone") {
			setJoining(null);
			toast.error(t("gone", { company }));
			return router.refresh();
		}
		track("invitation-accepted", { from });
		toast.success(t("joined", { company }));
		router.push(next);
		router.refresh();
	}

	return { joining, accept };
}

/**
 * Who sent it, in grey: "Invited by Galal Mohamed". Nothing for a sender we can't name, whose
 * account is deleted: the company's name says enough on its own.
 */
export function InvitedBy({ inviter }: { inviter: ReceivedInvitation["inviter"] }) {
	const t = useTranslations("invitation");
	if (inviter === null) return null;
	return (
		<span className="truncate text-body-sm text-mute">{t("invitedBy", { name: inviter })}</span>
	);
}

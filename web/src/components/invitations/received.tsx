"use client";

/**
 * The invitee's side of an invitation, shared by onboarding, the waitlist and the company switcher:
 * accepting it, and who sent it.
 */

import { type InvitationId, safe } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { ToastAction } from "@/components/common/toaster";
import type { AcceptResult } from "@/components/invitations/schema";

/** Accepting an invitation (server/organizations.ts), handed down so stories can stand in. */
export type AcceptInvitation = (id: InvitationId) => Promise<AcceptResult>;

/**
 * Accepts invitations: joined, it opens `next` with a toast; gone meanwhile, a toast and the page
 * read afresh, which drops it; failed, a toast that tries again. `joining` is the one on its way.
 */
export function useAcceptInvitation({
	acceptInvitation,
	next,
	from,
}: {
	/** Joins the invitation's company (AcceptInvitation). */
	acceptInvitation: AcceptInvitation;
	/** The page opened once joined: their jobs, or the page they signed up from. */
	next: string;
	/** Where it is accepted, for analytics. */
	from: "onboarding" | "waitlist" | "switcher";
}) {
	const t = useTranslations("invitation");
	const router = useRouter();
	/** The invitation on its way, null while none is. */
	const [joining, setJoining] = useState<ReceivedInvitation["id"] | null>(null);

	/** Accepts the invitation, then opens `next`, or says what came of it instead. */
	async function accept(invitation: ReceivedInvitation) {
		const company = invitation.orgName;
		/** The id of its failure toast, so it shows once however often accepting fails: "accept-5e2a…". */
		const toastId = `accept-${invitation.id}`;
		toast.dismiss(toastId);
		setJoining(invitation.id);
		const accepting = await safe(acceptInvitation(invitation.id));

		/** Failed: no longer joining, and a toast whose Try again accepts it again. */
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
		/** Cancelled, declined or expired meanwhile: a toast, and the page read afresh drops it. */
		const result = accepting.unwrap();
		if (result === "gone") {
			setJoining(null);
			toast.error(t("gone", { company }));
			return router.refresh();
		}

		/** Joined: counted, said in a toast, and on to `next`, read afresh in its new company. */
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
export function InvitedBy({
	inviter,
}: {
	/** The sender's full name; null once their account is deleted. */
	inviter: ReceivedInvitation["inviter"];
}) {
	const t = useTranslations("invitation");
	if (inviter === null) return null;
	return (
		<span className="truncate text-body-sm text-mute">{t("invitedBy", { name: inviter })}</span>
	);
}

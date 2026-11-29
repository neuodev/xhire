"use client";

/**
 * The invitations a recruiter on the waitlist was sent, as a line each on the waitlist page: who
 * invited them where, and Join.
 */
import { route } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/common/button";
import { type AcceptInvitation, useAcceptInvitation } from "@/components/invitations/received";

/**
 * The invitations waiting for a recruiter on the waitlist, each one centred line under it: the way
 * in, once that company is let in. Joining opens their jobs.
 */
export function InvitationLines({
	invitations,
	acceptInvitation,
}: {
	/** The invitations waiting for their email, the newest first. */
	invitations: ReceivedInvitation[];
	/** Joins the invitation's company (server/organizations.ts). */
	acceptInvitation: AcceptInvitation;
}) {
	/** Which invitation is joining, and how to join one, going on to their jobs once in. */
	const accepting = useAcceptInvitation({
		acceptInvitation,
		next: route("rJobs"),
		from: "waitlist",
	});
	return (
		<ul className="mt-8 flex max-w-full flex-col items-center gap-2 empty:hidden">
			{invitations.map((invitation) => (
				<InvitationLine
					key={invitation.id}
					invitation={invitation}
					joining={accepting.joining}
					onAccept={accepting.accept}
				/>
			))}
		</ul>
	);
}

/**
 * An invitation as one pill, as wide as its words: who invited them where, then Join. While one
 * joins, its Join spins and the rest wait.
 *
 *   ( ▦ Galal Mohamed invited you to Xhire  (Join) )
 *   ( ▦ You're invited to Xhire  (Join) )             its sender's account is deleted
 */
export function InvitationLine({
	invitation,
	joining,
	onAccept,
}: {
	/** The invitation the line shows. */
	invitation: ReceivedInvitation;
	/** The invitation joining, null while none is. */
	joining: ReceivedInvitation["id"] | null;
	/** Joins the invitation's company. */
	onAccept(invitation: ReceivedInvitation): void;
}) {
	const t = useTranslations("invitation");
	return (
		<li className="flex max-w-full items-center gap-2 rounded-pill bg-card py-1 ps-3 pe-1 shadow-card">
			<Building2 className="size-3.5 shrink-0 text-tertiary" aria-hidden />
			<span className="truncate text-menu text-body">
				<LineText invitation={invitation} />
			</span>
			<Button
				size="sm"
				track="accept-invitation"
				busy={joining === invitation.id}
				disabled={joining !== null}
				onClick={() => onAccept(invitation)}
			>
				{t("join")}
			</Button>
		</li>
	);
}

/**
 * The line's words: who invited them where, "Galal Mohamed invited you to Xhire"; only where,
 * "You're invited to Xhire", for a sender we can't name, whose account is deleted.
 */
function LineText({
	invitation,
}: {
	/** The invitation whose words these are. */
	invitation: ReceivedInvitation;
}) {
	const t = useTranslations("invitation");
	const company = invitation.orgName;
	if (invitation.inviter === null) return t.rich("invitedTo", { company, b: inInk });
	return t.rich("line", { name: invitation.inviter, company, b: inInk });
}

/** The company's name in the line, in ink: "Galal Mohamed invited you to Xhire". */
function inInk(chunks: ReactNode) {
	return <bdi className="font-medium text-ink">{chunks}</bdi>;
}

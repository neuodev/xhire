"use client";

/**
 * Onboarding's company step for a recruiter invited to companies: join one of them, or create a
 * company of their own with the company form, which leads back here.
 */

import type { ReceivedInvitation } from "@xhire/db/schemas";
import { Building2, ChevronRight, type LucideIcon, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthCard } from "@/components/auth/card";
import { Button } from "@/components/common/button";
import {
	type AcceptInvitation,
	InvitedBy,
	useAcceptInvitation,
} from "@/components/invitations/received";
import { OrganizationForm } from "@/components/organizations/form";

/** Joins one of the invitations, or opens the company form, whose foot leads back to them. */
export function ChooseCompany({
	invitations,
	next,
	acceptInvitation,
	createOrganization,
}: {
	/** The invitations waiting for the recruiter's email, the newest first. */
	invitations: ReceivedInvitation[];
	/** Where either way goes on to: the page they signed up from, or their jobs. */
	next: string;
	/** Joins the invitation's company (server/organizations.ts). */
	acceptInvitation: AcceptInvitation;
	/** Sets up a company of their own from the company form (server/organizations.ts). */
	createOrganization(form: unknown): Promise<void>;
}) {
	const t = useTranslations();
	/** Whether the company form shows instead of the invitations. */
	const [creating, setCreating] = useState(false);
	/** Which invitation is joining, and how to join one, going on to `next` once in. */
	const accepting = useAcceptInvitation({ acceptInvitation, next, from: "onboarding" });

	/** Creating one: the company form, its foot a way back to the invitations. */
	if (creating) {
		const back = (
			<Button
				variant="ghost"
				size="sm"
				track="back-to-invitations"
				onClick={() => setCreating(false)}
			>
				{t("invitation.back")}
			</Button>
		);
		return (
			<OrganizationForm
				title={t("onboarding.company.title")}
				description={t("onboarding.company.description")}
				submit={t("onboarding.company.submit")}
				next={next}
				createOrganization={createOrganization}
				foot={back}
			/>
		);
	}
	return (
		<ChoiceCard
			invitations={invitations}
			joining={accepting.joining}
			onAccept={accepting.accept}
			onCreate={() => setCreating(true)}
		/>
	);
}

/**
 * The choice as a card of Linear's, drawn from what it is handed: a row per invitation, the
 * company and who sent it, Join at its end; then Create a new company. While one joins, its Join
 * spins and the rest wait.
 *
 *          Choose a company
 *   ╭──────────────────────────────────╮
 *   │ ▦  Xhire                  (Join) │
 *   │    Invited by Galal Mohamed      │
 *   │ +  Create a new company        › │
 *   ╰──────────────────────────────────╯
 */
export function ChoiceCard({
	invitations,
	joining,
	onAccept,
	onCreate,
}: {
	/** The invitations waiting, a row each. */
	invitations: ReceivedInvitation[];
	/** The invitation joining, null while none is. */
	joining: ReceivedInvitation["id"] | null;
	/** Joins the invitation's company. */
	onAccept(invitation: ReceivedInvitation): void;
	/** Opens the company form instead. */
	onCreate(): void;
}) {
	const t = useTranslations("invitation");
	return (
		<AuthCard title={t("choose.title")} description={t("choose.description")}>
			<ul className="-m-4 flex flex-col divide-y-[0.5px] divide-card-ring">
				{invitations.map((invitation) => (
					<Choice
						key={invitation.id}
						invitation={invitation}
						joining={joining}
						onAccept={onAccept}
					/>
				))}
				<li>
					<button
						type="button"
						data-track="create-company-instead"
						disabled={joining !== null}
						onClick={onCreate}
						className="flex w-full cursor-pointer items-center gap-3 rounded-b-[10px] px-4 py-3 text-start text-ui-label text-ink transition-colors hover:bg-ghost-hover focus-visible:outline-2 focus-visible:outline-link disabled:pointer-events-none disabled:opacity-50"
					>
						<Tile icon={Plus} />
						<span className="flex-1">{t("create")}</span>
						<ChevronRight className="size-3.5 text-mute rtl:rotate-180" aria-hidden />
					</button>
				</li>
			</ul>
		</AuthCard>
	);
}

/** An invitation: its company and who sent it, then Join. */
function Choice({
	invitation,
	joining,
	onAccept,
}: {
	/** The invitation the row shows. */
	invitation: ReceivedInvitation;
	/** The invitation joining, null while none is: this one's Join spins, the others wait. */
	joining: ReceivedInvitation["id"] | null;
	/** Joins the invitation's company. */
	onAccept(invitation: ReceivedInvitation): void;
}) {
	const t = useTranslations("invitation");
	return (
		<li className="flex items-center gap-3 px-4 py-3">
			<Tile icon={Building2} />
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<bdi className="truncate text-ui-label text-ink">{invitation.orgName}</bdi>
				<InvitedBy inviter={invitation.inviter} />
			</div>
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

/** A choice's icon on a raised 32px square. */
function Tile({
	icon: Icon,
}: {
	/** The icon on the square: the company's building, or Create's plus. */
	icon: LucideIcon;
}) {
	return (
		<span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-card text-tertiary shadow-card">
			<Icon className="size-4" aria-hidden />
		</span>
	);
}

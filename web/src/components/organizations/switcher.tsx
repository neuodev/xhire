"use client";

import { Menu } from "@base-ui/react/menu";
import { type InvitationId, type OrgId, route, safe } from "@xhire/common";
import type { Membership, ReceivedInvitation } from "@xhire/db/schemas";
import { Building2, Check, ChevronDown, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { buttonVariants } from "@/components/common/button";
import { fittedPopup, MENU_OFFSET_PX, menuItem, menuList } from "@/components/common/select";
import { ToastAction } from "@/components/common/toaster";
import { Tooltip } from "@/components/common/tooltip";
import {
	type AcceptInvitation,
	InvitedBy,
	useAcceptInvitation,
} from "@/components/invitations/received";

/** The id of the toast a failed switch shows, so there is one at a time, gone once tried again. */
const FAILED_TOAST_ID = "switch-company-failed";

/** The switcher's props, which the sidebar passes on from the layout. */
export type SwitcherProps = {
	/** The recruiter's companies, the earliest joined first. */
	companies: Membership[];
	/** The one this browser works in. */
	current: Membership;
	/** The invitations waiting for the recruiter's email, the newest first. */
	invitations: ReceivedInvitation[];
	/** Moves this browser into another of them. */
	switchOrganization(id: OrgId): Promise<void>;
	/** Joins the company an invitation is to (invitations/received.tsx). */
	acceptInvitation: AcceptInvitation;
	/** Declines an invitation, which then leaves the menu. */
	declineInvitation(id: InvitationId): Promise<void>;
	/**
	 * Whether the menu ends with New company: on the platform, unless told; not on the waitlist
	 * (join/header.tsx), where a company of their own would wait too, and its page leads back there.
	 */
	newCompany?: boolean;
	/** Whether the menu is open as it first draws, for a story's still; closed in the app. */
	defaultOpen?: boolean;
};

/**
 * The sidebar's head, as Linear's workspace button, and the waitlist's (join/header.tsx), the way
 * back to a company let in: the company icon and the current company's name, as wide as they
 * are, and a chevron opening its menu. Its icon lines up with the links' under it (8px in). The
 * menu lists the recruiter's companies under their label, the current one checked, then the
 * invitations waiting, then New company under a divider, but on the waitlist. Picking another
 * shows its name at once, moves this browser into it and opens its jobs; a failure puts the name
 * back and says so in a toast that tries again. While invitations wait, a dot marks the icon, and
 * the trigger's label counts them for screen readers. A name reads in its own direction, so a
 * Latin one is cut at its end on an Arabic page too, and sits beside its icon whatever its
 * direction.
 *
 *   ▦• Xhire ⌄
 *   ┌───────────────────────────────┐
 *   │ Companies                     │
 *   │ ▦ Xhire                     ✓ │
 *   │───────────────────────────────│
 *   │ Invitations                   │
 *   │ ▦ Xsocial          (Join)  ×  │
 *   │   Invited by Youssef Adel     │
 *   │───────────────────────────────│
 *   │ + New company                 │
 *   └───────────────────────────────┘
 *
 * The actions come from the layout (server/organizations.ts), so stories can stand in for them.
 */
export function OrganizationSwitcher({
	companies,
	current,
	invitations,
	switchOrganization,
	acceptInvitation,
	declineInvitation,
	newCompany = true,
	defaultOpen = false,
}: SwitcherProps) {
	const t = useTranslations("switcher");
	const format = useFormatter();
	const router = useRouter();
	/** The company shown: `current`, or the one picked while the move is on its way (useOptimistic). */
	const [picked, showPicked] = useOptimistic(current);
	const [, startTransition] = useTransition();
	/** Joining an invitation's company, which opens its jobs. */
	const accepting = useAcceptInvitation({
		acceptInvitation,
		next: route("rJobs"),
		from: "switcher",
	});
	/** Declining an invitation, and the invitations shown less those on their way out. */
	const declining = useDecline({ invitations, declineInvitation });

	/**
	 * Moves into the company, then opens its jobs, read afresh as the session's company changed.
	 * Failed, the switcher falls back to `current` by itself and a toast offers to try again.
	 */
	function pick(company: Membership) {
		toast.dismiss(FAILED_TOAST_ID);
		startTransition(async () => {
			showPicked(company);
			const moved = await safe(switchOrganization(company.orgId));
			/** Moved: its jobs, read afresh. */
			if (moved.succeeded()) {
				track("company-switched", {});
				router.push(route("rJobs"));
				router.refresh();
				return;
			}
			/** Failed: a toast naming the company, whose Try again picks it again. */
			const retryButton = (
				<ToastAction track="retry-switch-company" onClick={() => pick(company)}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(t("failed", { name: company.orgName }), {
				id: FAILED_TOAST_ID,
				action: retryButton,
			});
		});
	}

	/**
	 * How many invitations wait, as the trigger's label says it: the count its plural is picked by,
	 * and the number shown, in Western digits whatever the page's language:
	 *   3 → { count: 3, shown: "3" } → "Switch company, 3 invitations"
	 */
	const waiting = {
		count: declining.shown.length,
		shown: format.number(declining.shown.length, { numberingSystem: "latn" }),
	};

	/** The company picked in the menu, by its id; picking the current one again does nothing. */
	function pickById(orgId: unknown) {
		const company = companies.find((each) => each.orgId === orgId);
		if (company === undefined || company.orgId === picked.orgId) return;
		pick(company);
	}

	return (
		<Menu.Root defaultOpen={defaultOpen}>
			<Menu.Trigger
				aria-label={t("label", waiting)}
				data-track="switch-company"
				className="relative flex h-7 max-w-full cursor-pointer items-center gap-2 rounded-[8px] ps-2 pe-1.5 text-ui-label text-ink transition-colors duration-150 hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-nav-active"
			>
				<Building2 className="size-4 shrink-0 text-sidebar-text" aria-hidden />
				<InvitationDot show={declining.shown.length > 0} />
				<span dir="auto" className="truncate">
					{picked.orgName}
				</span>
				<ChevronDown className="size-3 shrink-0 text-tertiary" aria-hidden />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={MENU_OFFSET_PX} className="z-50">
					<Menu.Popup className={fittedPopup}>
						<Menu.RadioGroup value={picked.orgId} onValueChange={pickById} className={menuList}>
							<GroupLabel label={t("companies")} />
							{companies.map((company) => (
								<Company key={company.orgId} company={company} />
							))}
						</Menu.RadioGroup>
						<Invitations
							invitations={declining.shown}
							onAccept={accepting.accept}
							onDecline={declining.decline}
						/>
						<NewCompany show={newCompany} label={t("newCompany")} />
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * Declines invitations, each hidden at once and back if declining fails, with a toast that tries
 * again. `shown` is the invitations less those on their way out.
 */
function useDecline({
	invitations,
	declineInvitation,
}: Pick<SwitcherProps, "invitations" | "declineInvitation">) {
	const t = useTranslations("invitation");
	const router = useRouter();
	/** The invitations shown: those handed in, less each one hidden while it is declined. */
	const [shown, hide] = useOptimistic(invitations, (list, id: ReceivedInvitation["id"]) =>
		list.filter((invitation) => invitation.id !== id),
	);
	const [, startTransition] = useTransition();

	/** Hides the invitation at once and declines it; a failure brings it back, with a toast. */
	function decline(invitation: ReceivedInvitation) {
		/** The invitation's own failure toast, so one shows per invitation however often it fails. */
		const toastId = `decline-${invitation.id}`;
		toast.dismiss(toastId);
		startTransition(async () => {
			hide(invitation.id);
			const declined = await safe(declineInvitation(invitation.id));
			/** Declined: the layout read afresh, which no longer has it. */
			if (declined.succeeded()) {
				track("invitation-declined", {});
				return router.refresh();
			}
			/** Failed: the transition ends, bringing it back, and a toast tries again. */
			const retryButton = (
				<ToastAction track="retry-decline-invitation" onClick={() => decline(invitation)}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(t("declineFailed"), { id: toastId, action: retryButton });
		});
	}

	return { shown, decline };
}

/** The dot on the company icon while invitations wait: ink, as nothing is wrong. */
function InvitationDot({
	show,
}: {
	/** Whether any invitation waits. */
	show: boolean;
}) {
	if (!show) return null;
	return (
		<span
			className="absolute start-4.5 top-1 size-[7px] rounded-full bg-ink ring-2 ring-app"
			aria-hidden
		/>
	);
}

/** A group's label in the menu: Companies, Invitations. */
function GroupLabel({
	label,
}: {
	/** The group's name: "Companies". */
	label: string;
}) {
	return (
		<Menu.GroupLabel className="flex h-7 items-center px-2 text-body-sm text-mute">
			{label}
		</Menu.GroupLabel>
	);
}

/** The invitations waiting, under a divider and their label; nothing while none wait. */
function Invitations({
	invitations,
	onAccept,
	onDecline,
}: {
	/** The invitations shown, the newest first. */
	invitations: ReceivedInvitation[];
	/** Joins an invitation's company. */
	onAccept(invitation: ReceivedInvitation): void;
	/** Declines an invitation. */
	onDecline(invitation: ReceivedInvitation): void;
}) {
	const t = useTranslations("switcher");
	if (invitations.length === 0) return null;
	return (
		<>
			<Menu.Separator className="border-hairline border-t" />
			<Menu.Group className={menuList}>
				<GroupLabel label={t("invitations")} />
				{invitations.map((invitation) => (
					<Invitation
						key={invitation.id}
						invitation={invitation}
						onAccept={onAccept}
						onDecline={onDecline}
					/>
				))}
			</Menu.Group>
		</>
	);
}

/**
 * An invitation in the menu: the company icon, its name over who sent it, then Join, which closes
 * the menu, and decline (×), which keeps it open as the row leaves.
 */
function Invitation({
	invitation,
	onAccept,
	onDecline,
}: {
	/** The invitation shown. */
	invitation: ReceivedInvitation;
	/** Joins its company: Join. */
	onAccept(invitation: ReceivedInvitation): void;
	/** Declines it: ×. */
	onDecline(invitation: ReceivedInvitation): void;
}) {
	const t = useTranslations("invitation");
	return (
		<div className="flex min-h-11 items-center gap-2.5 py-1 ps-2 pe-1">
			<Building2 className="size-3.5 shrink-0 text-tertiary" aria-hidden />
			<div className="flex min-w-0 flex-1 flex-col">
				<bdi className="truncate">{invitation.orgName}</bdi>
				<InvitedBy inviter={invitation.inviter} />
			</div>
			<Menu.Item
				data-track="accept-invitation"
				onClick={() => onAccept(invitation)}
				className={buttonVariants({ variant: "secondary", size: "sm" })}
			>
				{t("join")}
			</Menu.Item>
			<Tooltip content={t("decline")}>
				<Menu.Item
					data-track="decline-invitation"
					aria-label={t("decline")}
					closeOnClick={false}
					onClick={() => onDecline(invitation)}
					className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
				>
					<X className="size-3.5" aria-hidden />
				</Menu.Item>
			</Tooltip>
		</div>
	);
}

/**
 * A company in the menu: the company icon, its name beside it, and a check at the row's end while
 * it is the current one. The name only takes the room it needs, so a Latin one on an Arabic page
 * sits by its icon, not at the row's far end.
 */
function Company({
	company,
}: {
	/** One of the recruiter's companies. */
	company: Membership;
}) {
	return (
		<Menu.RadioItem
			value={company.orgId}
			closeOnClick
			data-track="pick-company"
			className={menuItem({ columns: "iconCheck" })}
		>
			<Building2 className="size-3.5 text-tertiary" aria-hidden />
			<span dir="auto" className="max-w-full justify-self-start truncate">
				{company.orgName}
			</span>
			<Menu.RadioItemIndicator className="col-start-3 text-ink">
				<Check className="size-3.5" aria-hidden />
			</Menu.RadioItemIndicator>
		</Menu.RadioItem>
	);
}

/**
 * New company, last, under a divider: a plus where the companies' icons sit, opening its page;
 * nothing where the menu offers none (`newCompany`).
 */
function NewCompany({
	show,
	label,
}: {
	/** Whether the menu offers it (`newCompany`). */
	show: boolean;
	/** Its label: "New company". */
	label: string;
}) {
	if (!show) return null;
	return (
		<>
			<Menu.Separator className="border-hairline border-t" />
			<div className={menuList}>
				<Menu.LinkItem
					render={<Link href={route("rNewCompany")} data-track="new-company" />}
					className={menuItem({ columns: "icon" })}
				>
					<Plus className="size-3.5 text-tertiary" aria-hidden />
					<span>{label}</span>
				</Menu.LinkItem>
			</div>
		</>
	);
}

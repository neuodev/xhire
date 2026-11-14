"use client";

import { Menu } from "@base-ui/react/menu";
import { safe } from "@xhire/common";
import type { Invitation } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { Send, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { fittedPopup, menuItem, menuList } from "@/components/common/select";
import { ToastAction } from "@/components/common/toaster";
import { Tooltip } from "@/components/common/tooltip";
import type { InviteForm, InviteResult } from "@/components/invitations/schema";
import { RoleValue, roleTrigger } from "@/components/members/role";
import { SettingRow } from "@/components/settings";

/** InvitationRow's props. */
type Props = {
	invitation: Invitation;
	/** Whether the viewer is an admin, who resends and cancels it. */
	admin: boolean;
	/** Sends it again (server/invitations.ts), its 7 days starting afresh. */
	invite(form: InviteForm): Promise<InviteResult>;
	cancelInvitation(id: string): Promise<void>;
};

/**
 * A pending invitation among the members, as a member's row: the email, "Invited" in grey under
 * it with its expiry on hover, and the role it joins with at the row's end. For an admin the role
 * is a menu: Resend invitation, then Cancel invitation in red. Cancelling hides the row at once
 * and brings it back if it fails, so neither asks first.
 *
 *   omar@xhire.net                    Member ⌄
 *   Invited
 */
export function InvitationRow({ invitation, admin, invite, cancelInvitation }: Props) {
	const t = useTranslations("settings.company");
	const router = useRouter();
	const [cancelled, hide] = useOptimistic(false);
	const [, startTransition] = useTransition();
	/** The id of the row's failure toast, so it shows once, gone once tried again. */
	const toastId = `invitation-${invitation.id}`;

	/** Cancels it, then reads the list afresh; a failure brings the row back. */
	function cancel() {
		toast.dismiss(toastId);
		startTransition(async () => {
			hide(true);
			const cancelling = await safe(cancelInvitation(invitation.id));
			if (cancelling.errored()) {
				const retryButton = (
					<ToastAction track="retry-cancel-invitation" onClick={cancel}>
						{t("retry")}
					</ToastAction>
				);
				toast.error(t("invitations.cancelFailed"), { id: toastId, action: retryButton });
				return;
			}
			track("invitation-cancelled", {});
			router.refresh();
		});
	}

	if (cancelled) return null;
	return (
		<SettingRow
			label={<bdi>{invitation.email}</bdi>}
			hint={<Invited expiresAt={invitation.expiresAt} />}
		>
			<InvitationRole invitation={invitation} admin={admin} invite={invite} onCancel={cancel} />
		</SettingRow>
	);
}

/** "Invited", and when it expires on hover, short with Western digits: "Expires Nov 21". */
function Invited({ expiresAt }: { expiresAt: number }) {
	const t = useTranslations("settings.company.invitations");
	const format = useFormatter();
	const date = format.dateTime(expiresAt, {
		day: "numeric",
		month: "short",
		numberingSystem: "latn",
	});
	return (
		<Tooltip content={t("expires", { date })}>
			<span>{t("invited")}</span>
		</Tooltip>
	);
}

/** The role it joins with: the menu resending or cancelling it for an admin, text otherwise. */
function InvitationRole({
	invitation,
	admin,
	invite,
	onCancel,
}: {
	invitation: Invitation;
	admin: boolean;
	invite: Props["invite"];
	onCancel(): void;
}) {
	const roles = useTranslations("admin.company.roles");
	if (!admin) return <span className="text-menu text-body">{roles(invitation.role)}</span>;
	return <InvitationMenu invitation={invitation} invite={invite} onCancel={onCancel} />;
}

/** An admin's menu on the invitation's role: Resend invitation, then Cancel invitation in red. */
function InvitationMenu({
	invitation,
	invite,
	onCancel,
}: {
	invitation: Invitation;
	invite: Props["invite"];
	onCancel(): void;
}) {
	const t = useTranslations("settings.company.invitations");
	const resend = useResend({ invitation, invite });
	return (
		<Menu.Root>
			<Menu.Trigger data-track="invitation-menu" className={cx(roleTrigger, "-me-2")}>
				<RoleValue role={invitation.role} />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4} className="z-50">
					<Menu.Popup className={fittedPopup}>
						<div className={menuList}>
							<Menu.Item data-track="resend-invitation" onClick={resend} className={menuItem()}>
								<Send className="size-3.5" aria-hidden />
								<span>{t("resend")}</span>
							</Menu.Item>
						</div>
						<Menu.Separator className="border-hairline border-t" />
						<div className={menuList}>
							<Menu.Item
								data-track="cancel-invitation"
								onClick={onCancel}
								className={menuItem({ className: "text-error" })}
							>
								<XCircle className="size-3.5" aria-hidden />
								<span>{t("cancel")}</span>
							</Menu.Item>
						</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * Sends the invitation again, then reads the list afresh for its new expiry. A failure is a toast
 * that tries again. Anything else it comes to (its email joined meanwhile) shows in the list read
 * afresh.
 */
function useResend({ invitation, invite }: { invitation: Invitation; invite: Props["invite"] }) {
	const t = useTranslations("settings.company");
	const auth = useTranslations("auth");
	const router = useRouter();
	/** The id of its failure toast, so it shows once, gone once tried again. */
	const toastId = `resend-${invitation.id}`;

	return async function resend() {
		toast.dismiss(toastId);
		const sending = await safe(invite({ email: invitation.email, role: invitation.role }));
		if (sending.errored()) {
			const retryButton = (
				<ToastAction track="retry-resend-invitation" onClick={resend}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(t("invitations.sendFailed"), { id: toastId, action: retryButton });
			return;
		}
		const result = sending.unwrap();
		if (result === "limited") return void toast.error(auth("limited"));
		if (result === "sent") {
			track("invitation-sent", { role: invitation.role });
			toast.success(t("invitations.resent"));
		}
		router.refresh();
	};
}

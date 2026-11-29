"use client";

import { Menu } from "@base-ui/react/menu";
import { type InvitationId, safe, type UserId } from "@xhire/common";
import type { Invitation, Member, MemberRole, Page } from "@xhire/db/schemas";
import { UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { ConfirmDialog } from "@/components/common/confirm";
import { MoreRows } from "@/components/common/more";
import { menuItem } from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { ToastAction } from "@/components/common/toaster";
import { InviteMember } from "@/components/invitations/dialog";
import { InvitationRow } from "@/components/invitations/row";
import type { InviteForm, InviteResult } from "@/components/invitations/schema";
import { useMemberName } from "@/components/members/name";
import { RolePicker } from "@/components/members/role";
import { SettingRow, SettingsSection } from "@/components/settings";
import { usePages } from "@/hooks/pages";

/** MemberList's props. */
type Props = {
	/** The company's members, the earliest to join first. */
	members: Member[];
	/** Its invitations still waiting, the newest first, after the members. */
	invitations: Invitation[];
	/** The recruiter viewing, whose row says "You" and whose role nobody changes here. */
	me: UserId;
	/** Whether they are an admin, who changes the others' roles and removes them. */
	admin: boolean;
	/** The company's name, as the remove dialog says it. */
	company: string;
	/** Makes another member an admin or a member (server/members.ts). */
	setRole(change: { userId: UserId; role: MemberRole }): Promise<"done" | "needs-admin">;
	/** Takes another member out of the company. */
	removeMember(userId: UserId): Promise<void>;
	/** Invites an email, or sends its invitation again (server/invitations.ts). */
	invite(form: InviteForm): Promise<InviteResult>;
	/** Cancels an invitation still waiting (server/invitations.ts). */
	cancelInvitation(id: InvitationId): Promise<void>;
};

/**
 * The company's members in settings, as Sessions' rows: each one's name, their email in grey under
 * it, and their role at the row's end, then the invitations waiting (InvitationRow). For an admin,
 * Invite sits beside the heading, and each other member's role is a menu changing it or removing
 * them; a role nobody can change here is text. Every row ends at the card's edge.
 *
 *   Members                                  (Invite)
 *   ╭──────────────────────────────────────────╮
 *   │ Galal Mohamed  You                 Admin │
 *   │ galal@xhire.net                          │
 *   │ Omar Khaled                     Member ⌄ │
 *   │ omar@xhire.net                           │
 *   │ karim@xhire.net                 Member ⌄ │
 *   │ Invited                                  │
 *   ╰──────────────────────────────────────────╯
 */
export function MemberList({
	members,
	invitations,
	me,
	admin,
	company,
	setRole,
	removeMember,
	invite,
	cancelInvitation,
}: Props) {
	const t = useTranslations("settings.company");
	/** The member the remove dialog asks about, kept while it closes so its words stay. */
	const [removing, setRemoving] = useState<Member | null>(null);
	/** Whether the remove dialog is open. */
	const [open, setOpen] = useState(false);

	/** Asks whether to remove the member. */
	function askRemove(member: Member) {
		setRemoving(member);
		setOpen(true);
	}

	return (
		<>
			<SettingsSection
				title={t("members")}
				action={<InviteMember show={admin} company={company} invite={invite} />}
			>
				{members.map((member) => (
					<MemberRow
						key={member.userId}
						member={member}
						you={member.userId === me}
						admin={admin}
						setRole={setRole}
						onRemove={() => askRemove(member)}
					/>
				))}
				{invitations.map((invitation) => (
					<InvitationRow
						key={invitation.id}
						invitation={invitation}
						admin={admin}
						invite={invite}
						cancelInvitation={cancelInvitation}
					/>
				))}
			</SettingsSection>
			<RemoveDialog
				member={removing}
				open={open}
				company={company}
				removeMember={removeMember}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

/** PagedMemberList's props: MemberList's, its members read a page at a time. */
type PagedProps = Omit<Props, "members"> & {
	/** The first page of the company's members, read on the server (server/members.ts). */
	first: Page<Member>;
	/** Reads the page after a cursor, null for the first (server/members.ts, loadMembers). */
	loadMembers(after: string | null): Promise<Page<Member>>;
};

/**
 * MemberList, its members read a page at a time, as a team can grow without bound: the first page
 * from the server, each next one as the list's end scrolls into view (usePages, MoreRows). A role
 * changed or a member removed reads the page afresh, which hands a new first page: the list starts
 * again from it, keyed by its members and their roles, as the pages after it moved.
 *   [Galal admin, Omar member] → key "3f9a…:admin,9c0d…:member"; Omar made an admin → a new list
 */
export function PagedMemberList({ first, ...props }: PagedProps) {
	const version = first.items.map((member) => `${member.userId}:${member.role}`).join(",");
	return <MemberPages key={version} first={first} {...props} />;
}

/** The pages of members read so far, as one MemberList, then the next page on its way. */
function MemberPages({ first, loadMembers, ...props }: PagedProps) {
	const pages = usePages({ load: loadMembers, first });
	return (
		<>
			<MemberList members={pages.items} {...props} />
			<MoreRows pages={pages}>
				<Skeleton className="h-15 w-full rounded-[10px]" />
			</MoreRows>
		</>
	);
}

/** A member's row: their name, "You" on the viewer's own, their email, and their role. */
function MemberRow({
	member,
	you,
	admin,
	setRole,
	onRemove,
}: {
	/** The member shown. */
	member: Member;
	/** Whether they are the recruiter viewing. */
	you: boolean;
	/** Whether the recruiter viewing is an admin. */
	admin: boolean;
	/** Changes their role. */
	setRole: Props["setRole"];
	/** Asks whether to remove them. */
	onRemove(): void;
}) {
	/** Their name, or "No name" with none: "Galal Mohamed". */
	const name = useMemberName(member);
	return (
		<SettingRow label={<MemberName name={name} you={you} />} hint={member.email}>
			<Role
				member={member}
				name={name}
				editable={admin && !you}
				setRole={setRole}
				onRemove={onRemove}
			/>
		</SettingRow>
	);
}

/** A member's name, read in its own direction, and "You" in grey after the viewer's. */
function MemberName({
	name,
	you,
}: {
	/** Their name: "Galal Mohamed". */
	name: string;
	/** Whether they are the recruiter viewing. */
	you: boolean;
}) {
	return (
		<>
			<bdi>{name}</bdi>
			<You show={you} />
		</>
	);
}

/** "You", after the viewer's own name. */
function You({
	show,
}: {
	/** Whether the row is the viewer's own. */
	show: boolean;
}) {
	const t = useTranslations("settings.company");
	if (!show) return null;
	return <span className="ms-2 text-mute">{t("you")}</span>;
}

/** A member's role: the menu changing it when the viewer can, text otherwise. */
function Role({
	member,
	name,
	editable,
	setRole,
	onRemove,
}: {
	/** The member whose role it is. */
	member: Member;
	/** Their name, as the failure toast says it. */
	name: string;
	/** Whether the viewer may change it: an admin, on another member's row. */
	editable: boolean;
	/** Changes their role. */
	setRole: Props["setRole"];
	/** Asks whether to remove them. */
	onRemove(): void;
}) {
	const t = useTranslations("admin.company.roles");
	if (!editable) return <span className="text-menu text-body">{t(member.role)}</span>;
	return <RoleMenu member={member} name={name} setRole={setRole} onRemove={onRemove} />;
}

/**
 * The menu on another member's role, for an admin: Admin and Member, each with what it can do, the
 * current one checked, then Remove from company in red. Its pill reaches 8px into the row's inset,
 * so its chevron ends where a plain role's last letter does. A role picked shows at once; a failure
 * puts it back and says so in a toast that tries again. Two admins making each other members at
 * once can't leave the company none: the second change is refused, and its toast says why.
 */
function RoleMenu({
	member,
	name,
	setRole,
	onRemove,
}: {
	/** The member whose role it changes. */
	member: Member;
	/** Their name, as the failure toast says it. */
	name: string;
	/** Changes their role. */
	setRole: Props["setRole"];
	/** Asks whether to remove them: the menu's Remove from company. */
	onRemove(): void;
}) {
	const t = useTranslations("settings.company");
	const router = useRouter();
	/** The role shown: the member's, or the one picked while the change is on its way. */
	const [role, showRole] = useOptimistic(member.role);
	const [, startTransition] = useTransition();
	/** The id of the row's failure toast, so it shows once, gone once tried again. */
	const toastId = `change-role-${member.userId}`;

	/**
	 * Shows the role picked at once and changes it, then reads the list afresh. Each outcome:
	 *   failed      → the role goes back, and a toast naming them tries again
	 *   needs-admin → the role goes back, and a toast says the company needs an admin
	 *   done        → tracked, and the list read afresh shows it for good
	 */
	function change(next: MemberRole) {
		toast.dismiss(toastId);
		startTransition(async () => {
			showRole(next);
			const changed = await safe(setRole({ userId: member.userId, role: next }));
			/** Failed: the transition ends, putting the role back, and a toast tries again. */
			if (changed.errored()) {
				const retryButton = (
					<ToastAction track="retry-change-role" onClick={() => change(next)}>
						{t("retry")}
					</ToastAction>
				);
				toast.error(t("roleFailed", { name }), { id: toastId, action: retryButton });
				return;
			}
			/** Done, or refused as the last admin's; either way the list is read afresh. */
			const outcome = changed.unwrap();
			if (outcome === "needs-admin") toast.error(t("needsAdmin"), { id: toastId });
			if (outcome === "done") track("member-role-changed", { role: next });
			router.refresh();
		});
	}

	return (
		<RolePicker role={role} onPick={change} track="member-role" className="-me-2">
			<Menu.Item
				data-track="remove-member"
				onClick={onRemove}
				className={menuItem({ columns: "icon", className: "text-error" })}
			>
				<UserMinus className="size-3.5" aria-hidden />
				<span>{t("remove")}</span>
			</Menu.Item>
		</RolePicker>
	);
}

/** The dialog asking to remove a member, once one was asked about. */
function RemoveDialog({
	member,
	...props
}: {
	/** The member asked about; null before anyone was. */
	member: Member | null;
	/** Whether the dialog is open. */
	open: boolean;
	/** The company's name, as the dialog says it. */
	company: string;
	/** Takes the member out of the company. */
	removeMember: Props["removeMember"];
	/** Closes the dialog. */
	onClose(): void;
}) {
	if (member === null) return null;
	return <RemoveConfirm member={member} {...props} />;
}

/**
 * Asks once before removing the member (ConfirmDialog), then removes them: the dialog closes, a
 * toast says so and their row leaves. A failure is a toast, and the dialog stays open to try again.
 */
function RemoveConfirm({
	member,
	open,
	company,
	removeMember,
	onClose,
}: {
	/** The member asked about. */
	member: Member;
	/** Whether the dialog is open. */
	open: boolean;
	/** The company's name, as the dialog says it. */
	company: string;
	/** Takes the member out of the company. */
	removeMember: Props["removeMember"];
	/** Closes the dialog. */
	onClose(): void;
}) {
	const t = useTranslations("settings.company");
	const router = useRouter();
	/** Their name, as the dialog and its toasts say it: "Remove Omar Khaled?". */
	const name = useMemberName(member);

	/**
	 * Removes them, then reads the list afresh. A failure throws, which ConfirmDialog tells in its
	 * toast while it stays open; true tells it to close.
	 */
	async function remove() {
		await removeMember(member.userId);
		track("member-removed", {});
		toast.success(t("removed", { name }));
		onClose();
		router.refresh();
		return true;
	}

	return (
		<ConfirmDialog
			open={open}
			title={t("removeTitle", { name })}
			description={t("removeAbout", { name, company })}
			action={t("removeAction")}
			danger
			track="remove-member"
			failed={t("removeFailed", { name })}
			onConfirm={remove}
			onClose={onClose}
		/>
	);
}

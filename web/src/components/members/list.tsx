"use client";

import { Menu } from "@base-ui/react/menu";
import { safe, type UserId } from "@xhire/common";
import { MEMBER_ROLES, type Member, type MemberRole } from "@xhire/db/schemas";
import { Check, ChevronDown, UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { ConfirmDialog } from "@/components/common/confirm";
import { fittedPopup, menuItem, menuList } from "@/components/common/select";
import { ToastAction } from "@/components/common/toaster";
import { useMemberName } from "@/components/members/name";
import { SettingRow, SettingsSection } from "@/components/settings";

/** MemberList's props. */
type Props = {
	/** The company's members, the earliest to join first. */
	members: Member[];
	/** The recruiter viewing, whose row says "You" and whose role nobody changes here. */
	me: UserId;
	/** Whether they are an admin, who changes the others' roles and removes them. */
	admin: boolean;
	/** The company's name, as the remove dialog says it. */
	company: string;
	/** Makes another member an admin or a member (server/members.ts). */
	setRole(change: { userId: string; role: MemberRole }): Promise<"done" | "needs-admin">;
	/** Takes another member out of the company. */
	removeMember(userId: string): Promise<void>;
};

/**
 * The company's members in settings, as Sessions' rows: each one's name, their email in grey under
 * it, and their role at the row's end. For an admin, each other member's role is a menu changing it
 * or removing them; a role nobody can change here is text. Every row ends at the card's edge.
 *
 *   Members
 *   ╭──────────────────────────────────────────╮
 *   │ Galal Mohamed  You                 Admin │
 *   │ galal@xhire.net                          │
 *   │ Omar Khaled                     Member ⌄ │
 *   │ omar@xhire.net                           │
 *   ╰──────────────────────────────────────────╯
 */
export function MemberList({ members, me, admin, company, setRole, removeMember }: Props) {
	const t = useTranslations("settings.company");
	/** The member the remove dialog asks about, kept while it closes so its words stay. */
	const [removing, setRemoving] = useState<Member | null>(null);
	const [open, setOpen] = useState(false);

	/** Asks whether to remove the member. */
	function askRemove(member: Member) {
		setRemoving(member);
		setOpen(true);
	}

	return (
		<>
			<SettingsSection title={t("members")}>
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

/** A member's row: their name, "You" on the viewer's own, their email, and their role. */
function MemberRow({
	member,
	you,
	admin,
	setRole,
	onRemove,
}: {
	member: Member;
	you: boolean;
	admin: boolean;
	setRole: Props["setRole"];
	onRemove(): void;
}) {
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
function MemberName({ name, you }: { name: string; you: boolean }) {
	return (
		<>
			<bdi>{name}</bdi>
			<You show={you} />
		</>
	);
}

/** "You", after the viewer's own name. */
function You({ show }: { show: boolean }) {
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
	member: Member;
	name: string;
	editable: boolean;
	setRole: Props["setRole"];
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
	member: Member;
	name: string;
	setRole: Props["setRole"];
	onRemove(): void;
}) {
	const t = useTranslations("settings.company");
	const roles = useTranslations("admin.company.roles");
	const router = useRouter();
	/** The role shown: the member's, or the one picked while the change is on its way. */
	const [role, showRole] = useOptimistic(member.role);
	const [, startTransition] = useTransition();
	/** The id of the row's failure toast, so it shows once, gone once tried again. */
	const toastId = `change-role-${member.userId}`;

	/** Changes the role, then reads the list afresh. */
	function change(next: MemberRole) {
		toast.dismiss(toastId);
		startTransition(async () => {
			showRole(next);
			const changed = await safe(setRole({ userId: member.userId, role: next }));
			if (changed.errored()) {
				const retryButton = (
					<ToastAction track="retry-change-role" onClick={() => change(next)}>
						{t("retry")}
					</ToastAction>
				);
				toast.error(t("roleFailed", { name }), { id: toastId, action: retryButton });
				return;
			}
			const outcome = changed.unwrap();
			if (outcome === "needs-admin") toast.error(t("needsAdmin"), { id: toastId });
			if (outcome === "done") track("member-role-changed", { role: next });
			router.refresh();
		});
	}

	/** The role picked in the menu. */
	function pick(value: unknown) {
		const next = MEMBER_ROLES.find((each) => each === value);
		if (next !== undefined) change(next);
	}

	return (
		<Menu.Root>
			<Menu.Trigger
				data-track="member-role"
				className="-me-2 flex h-7 cursor-pointer items-center gap-1 rounded-pill ps-2 pe-2 text-menu text-body transition-colors hover:bg-ghost-hover focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-ghost-hover"
			>
				{roles(role)}
				<ChevronDown className="size-3 shrink-0 text-tertiary" aria-hidden />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4} className="z-50">
					<Menu.Popup className={fittedPopup}>
						<Menu.RadioGroup value={role} onValueChange={pick} className={menuList}>
							{MEMBER_ROLES.map((each) => (
								<RoleItem key={each} role={each} />
							))}
						</Menu.RadioGroup>
						<Menu.Separator className="border-hairline border-t" />
						<div className={menuList}>
							<Menu.Item
								data-track="remove-member"
								onClick={onRemove}
								className={menuItem({ columns: "icon", className: "text-error" })}
							>
								<UserMinus className="size-3.5" aria-hidden />
								<span>{t("remove")}</span>
							</Menu.Item>
						</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** A role in the menu: its name over what it can do, and a check at the row's end while it is the member's. */
function RoleItem({ role }: { role: MemberRole }) {
	const t = useTranslations("settings.company.about");
	const roles = useTranslations("admin.company.roles");
	return (
		<Menu.RadioItem
			value={role}
			closeOnClick
			data-track={`make-${role}`}
			className={menuItem({ columns: "check" })}
		>
			<span className="flex flex-col gap-0.5">
				{roles(role)}
				<span className="text-body-sm text-mute">{t(role)}</span>
			</span>
			<Menu.RadioItemIndicator className="col-start-2 text-ink">
				<Check className="size-3.5" aria-hidden />
			</Menu.RadioItemIndicator>
		</Menu.RadioItem>
	);
}

/** The dialog asking to remove a member, once one was asked about. */
function RemoveDialog({
	member,
	...props
}: {
	member: Member | null;
	open: boolean;
	company: string;
	removeMember: Props["removeMember"];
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
	member: Member;
	open: boolean;
	company: string;
	removeMember: Props["removeMember"];
	onClose(): void;
}) {
	const t = useTranslations("settings.company");
	const router = useRouter();
	const name = useMemberName(member);

	/** Removes them, then reads the list afresh. */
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

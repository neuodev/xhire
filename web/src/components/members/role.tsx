"use client";

import { Menu } from "@base-ui/react/menu";
import { MEMBER_ROLES, type MemberRole } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { fittedPopup, MENU_OFFSET_PX, menuItem, menuList } from "@/components/common/select";

/**
 * A role as a menu's trigger: its name and a chevron in a pill, filled while hovered or open. At a
 * settings row's end it reaches 8px into the row's inset (`-me-2`), so its chevron ends where a
 * plain role's last letter does.
 */
export const roleTrigger =
	"flex h-7 cursor-pointer items-center gap-1 rounded-pill ps-2 pe-2 text-menu text-body transition-colors hover:bg-ghost-hover focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-ghost-hover";

/** What a role's trigger shows: the role's name, then the chevron. */
export function RoleValue({
	role,
}: {
	/** The role shown. */
	role: MemberRole;
}) {
	const t = useTranslations("admin.company.roles");
	return (
		<>
			{t(role)}
			<ChevronDown className="size-3 shrink-0 text-tertiary" aria-hidden />
		</>
	);
}

/**
 * Picks a role from a menu: Admin and Member, each with what it can do, the picked one checked;
 * then, under a line, any other actions it is handed (a member's Remove).
 *
 *   Member ⌄
 *   ╭──────────────────────────────────────────╮
 *   │ Admin                                    │
 *   │ Edits the company and manages members.   │
 *   │ Member                                 ✓ │
 *   │ Works on the company's jobs.             │
 *   ╰──────────────────────────────────────────╯
 */
export function RolePicker({
	role,
	onPick,
	track,
	className,
	children,
}: {
	/** The role picked now, checked in the menu and shown on its trigger. */
	role: MemberRole;
	/** Told the role picked. */
	onPick(role: MemberRole): void;
	/** The trigger's analytics id, and the start of each role's: "member-role" → "member-role-admin". */
	track: string;
	/** The trigger's own classes, after roleTrigger's: "-me-2" at a row's end. */
	className?: string;
	/** The actions under the roles, after a line: a member's Remove; none for no line. */
	children?: ReactNode;
}) {
	/** Tells onPick the role picked in the menu, which Base UI hands back untyped. */
	function pick(value: unknown) {
		const picked = MEMBER_ROLES.find((each) => each === value);
		if (picked !== undefined) onPick(picked);
	}

	return (
		<Menu.Root>
			<Menu.Trigger data-track={track} className={cx(roleTrigger, className)}>
				<RoleValue role={role} />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={MENU_OFFSET_PX} className="z-50">
					<Menu.Popup className={fittedPopup}>
						<Menu.RadioGroup value={role} onValueChange={pick} className={menuList}>
							{MEMBER_ROLES.map((each) => (
								<RoleItem key={each} role={each} track={track} />
							))}
						</Menu.RadioGroup>
						<MoreActions>{children}</MoreActions>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * A role in the menu: its name over what it can do, and a check at the row's end while it is
 * picked. Tracked under its picker's id: "member-role-admin", "invite-role-admin".
 */
function RoleItem({
	role,
	track,
}: {
	/** The role this item picks. */
	role: MemberRole;
	/** Its picker's analytics id, which the item's starts with. */
	track: string;
}) {
	const t = useTranslations("settings.company.about");
	const roles = useTranslations("admin.company.roles");
	return (
		<Menu.RadioItem
			value={role}
			closeOnClick
			data-track={`${track}-${role}`}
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

/** The actions after the roles, under a line; nothing when there are none. */
function MoreActions({
	children,
}: {
	/** The actions; undefined for none. */
	children: ReactNode;
}) {
	if (children === undefined) return null;
	return (
		<>
			<Menu.Separator className="border-hairline border-t" />
			<div className={menuList}>{children}</div>
		</>
	);
}

import type { Member } from "@xhire/db/schemas";
import { CircleUser } from "lucide-react";
import { useTranslations } from "next-intl";

import { ListNone, ListRows, RowName, RowText, rowVariants } from "@/components/common/list";

/**
 * A company's members, as a Linear list across the page: one 36px row per person, the earliest to
 * join first, all at once, as a company's team is short.
 *
 *   ◯  Galal Mohamed   galal@xhire.net                                    Admin
 */
export function MemberList({ members }: { members: Member[] }) {
	const t = useTranslations("admin.company");
	if (members.length === 0) return <ListNone text={t("noMembers")} />;
	return (
		<ListRows>
			{members.map((member) => (
				<MemberItem key={member.userId} member={member} />
			))}
		</ListRows>
	);
}

/** A person's row: their name, their email in grey, and their role at its end. */
function MemberItem({ member }: { member: Member }) {
	const t = useTranslations("admin.company");

	/** What the row is named: an account with no name yet says so. */
	const fullName = readName(member);
	const shownName = fullName === null ? t("noName") : fullName;
	return (
		<li className={rowVariants()}>
			<CircleUser className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText name={<RowName>{shownName}</RowName>}>{member.email}</RowText>
			<span className="shrink-0 text-body-sm text-mute">{t(`roles.${member.role}`)}</span>
		</li>
	);
}

/**
 * The member's first and last names joined, as far as they gave them; null with neither:
 *   ("Galal", "Mohamed") → "Galal Mohamed"   ("Galal", null) → "Galal"   (null, null) → null
 */
function readName(member: Member): string | null {
	const parts = [member.firstName, member.lastName].filter((part) => part !== null);
	if (parts.length === 0) return null;
	return parts.join(" ");
}
